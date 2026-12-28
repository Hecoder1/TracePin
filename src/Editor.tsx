import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronRight, ClipboardPaste, Copy, Ellipsis, FileUp, LoaderCircle, Maximize2, Minimize2, PencilLine, Sparkles, Terminal, Trash2, Upload, WrapText } from 'lucide-react'
import type { Analysis } from './analysis'
import { groupLines, type Entry } from './core'

type EditorProps = {
  entry: Entry
  result: Analysis | null
  editing: boolean
  busy: boolean
  filter: boolean
  wrap: boolean
  expanded: boolean
  jump: number
  focus: number
  onFilter: () => void
  onWrap: () => void
  onExpand: () => void
  onStart: () => void
  onFile: (file: File) => void
  onEdit: (raw: string) => void
  onClear: () => void
  onPasteButton: () => void
  onCopy: (value: string, label: string) => Promise<boolean>
}

const tokens = /(\b\d{2}:\d{2}:\d{2}(?:[.,]\d+)?Z?|\b(?:INFO|WARN(?:ING)?|ERROR|DEBUG|TRACE|FATAL|PANIC)\b|\[[\w-]+\]|^\s*at\s|\(.*?:\d+:\d+\)$)/g

function Syntax({ text }: { text: string }) {
  if (text.length > 3000) return <>{text}</>
  return <>{text.split(tokens).map((part, i) => {
    if (!(i % 2)) return part
    const type = /^\d/.test(part) ? 'time' : part[0] === '[' ? 'scope'
      : part[0] === '(' ? 'path' : part.trim().toLowerCase()
    return <span key={i} className={'token-' + type}>{part}</span>
  })}</>
}

function LogView({ result, root, wrap, filter, jump, edit }: {
  result: Analysis; root: number | null; filter: boolean; wrap: boolean; jump: number; edit: () => void
}) {
  const [expanded, setExpanded] = useState(new Set<number>())
  const scrollRef = useRef<HTMLDivElement>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState<number | null>(null)
  const { rows, hidden } = useMemo(() => groupLines(result.lines, root, filter, expanded), [result, root, filter, expanded])
  const target = rows.findIndex(r => !r.count && r.number === root)
  const from = Math.floor(Math.max(0, Math.min(page ?? target, rows.length - 1)) / 300) * 300
  const end = Math.min(from + 300, rows.length)

  useLayoutEffect(() => {
    if (page !== null) return
    const box = scrollRef.current
    const row = anchor.current
    if (box && row) {
      const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
      if (top < box.scrollTop || top + row.offsetHeight > box.scrollTop + box.clientHeight || jump > 0) {
        box.scrollTop = top - (box.clientHeight - row.offsetHeight) / 2
      }
      box.scrollLeft = 0
      if (jump > 0) row.animate([{ backgroundColor: 'rgba(255,87,105,.54)' }, {backgroundColor: 'rgba(255,87,105,.14)'}], {duration: 850})
    }
  }, [jump, filter, root, page, wrap])
  useLayoutEffect(() => { setPage(null) }, [jump, filter, root])
  useEffect(() => { if (!filter) setExpanded(new Set()) }, [filter])

  function toggle(number: number) {
    setPage(from)
    const next = new Set(expanded)
    if (next.has(number)) next.delete(number)
    else next.add(number)
    setExpanded(next)
  }
  function changePage(index: number) {
    setPage(index)
    scrollRef.current?.scrollTo(0, 0)
  }
  return (
    <div className={'log-area' + (wrap ? ' wrap-lines' : '')} ref={scrollRef} tabIndex={0} aria-label="分析后的日志，双击可编辑">
      <div className="rows" style={{'--digits': Math.max(2, String(result.lines.length).length)} as React.CSSProperties}>
        {from > 0 && <button className="page-switch" onClick={() => changePage(from - 300)}>↑ 查看前面的日志</button>}
        {rows.slice(from, end).map(({number, count, folded}) => {
          if (count) return (
            <button key={'group-' + number} className="fold-row" aria-expanded={!folded}
              onClick={() => toggle(number)}>
              <span className="gutter"><Ellipsis size={15} /></span>
              <span className="fold-text">{folded ? <ChevronRight /> : <ChevronDown />}
                {folded ? '已折叠 ' + count + ' 行干扰日志' : '收起 ' + count + ' 行干扰日志'}
              </span>
            </button>
          )
          const line = result.lines[number - 1]
          const isRoot = number === root
          return (
            <div key={number} ref={isRoot ? anchor : null} className={'log-line' + (isRoot ? ' root-line' : '')}
              onDoubleClick={edit} data-line={number}>
              <span className="gutter">{number}</span>
              <span className="line-text">{isRoot ? line.text : <Syntax text={line.text} />}</span>
              {isRoot && <span className="root-tag">根因</span>}
            </div>
          )
        })}
        {end < rows.length && <button className="page-switch" onClick={() => changePage(end)}>↓ 查看后面的日志</button>}
      </div>
      <span className="sr-only">已隐藏 {hidden} 行</span>
    </div>
  )
}

export default function Editor(p: EditorProps) {
  const {entry, result, editing, busy, expanded, onCopy} = p
  const input = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const [dragging, setDragging] = useState(false)
  const [copied, setCopied] = useState(false)
  const canEdit = editing || !result
  const length = useMemo(() => result?.lines.length ?? (entry.raw ? entry.raw.split(/\r\n?|\n/).length : 0), [entry.raw, result])
  useEffect(() => {
    if (canEdit && !busy) area.current?.focus()
  }, [p.focus, canEdit, busy])
  const toggleTitle = expanded ? '退出全屏 (Esc)' : '全屏查看'
  const selectFile = () => input.current?.click()
  const edit = () => p.onEdit(entry.raw)
  const root = entry.ai ? entry.ai.rootLine : result?.rootLine ?? null

  return (
    <section className={'panel editor' + (expanded ? ' fullscreen' : '')}
      onDragOver={e => {e.preventDefault(); setDragging(true)}}
      onDragLeave={e => {if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false)}}
      onDrop={e => {
        e.preventDefault()
        setDragging(false)
        if (e.dataTransfer.files[0]) p.onFile(e.dataTransfer.files[0])
      }}>
      <header className="panel-head">
        <h2><Terminal size={21} strokeWidth={2.4} />日志输入</h2>
        {entry.sample && <span className="sample-badge">示例</span>}
        <div className="panel-tools">
          <input ref={input} type="file" hidden accept=".log,.txt,.out,.err,.json,.jsonl,.ndjson,.csv,text/*,application/json" onChange={e => {
            if (e.target.files?.[0]) p.onFile(e.target.files[0])
            e.target.value = ''
          }} />
          <button className="text-tool" onClick={selectFile} title="导入文本日志" aria-label="导入文件"><Upload /><span>导入文件</span></button>
          <i className="divider" />
          {!canEdit && <button title="编辑原始日志" aria-label="编辑原始日志" onClick={edit}><PencilLine /></button>}
          <button className="wrap-btn" title="自动换行" aria-label="自动换行" aria-pressed={p.wrap} onClick={p.onWrap}><WrapText /></button>
          <button disabled={!entry.raw} title="复制原始日志" aria-label="复制原始日志" onClick={async () => {
            if (!await onCopy(entry.raw, '原始日志')) return
            setCopied(true)
            setTimeout(() => setCopied(false), 1600)
          }}>{copied ? <Check /> : <Copy />}</button>
          <button disabled={!entry.raw} title="清空日志" aria-label="清空日志" onClick={p.onClear}><Trash2 /></button>
          <button title={toggleTitle} aria-label={toggleTitle} onClick={p.onExpand}>{expanded ? <Minimize2 /> : <Maximize2 />}</button>
        </div>
      </header>
      {canEdit ? <div className="input-area">
        <textarea ref={area} aria-label="粘贴或编辑日志" value={entry.raw} spellCheck={false}
          wrap={p.wrap ? 'soft' : 'off'} readOnly={busy}
          onChange={e => p.onEdit(e.target.value)} />
        {!entry.raw && <div className="empty-input">
          <ClipboardPaste size={34} strokeWidth={1.5}/>
          <strong>在这里粘贴报错堆栈或日志</strong>
          <span>也可以拖入日志文件，单次最多 5 MB</span>
          <button className="btn" onClick={p.onPasteButton}><ClipboardPaste />从剪贴板粘贴</button>
        </div>}
      </div> : (
        <LogView key={entry.time} result={result} root={root} wrap={p.wrap} filter={p.filter} jump={p.jump} edit={edit} />
      )}
      <footer className="editor-bottom">
        <button className="switch-label" role="switch" aria-checked={p.filter} onClick={p.onFilter}>
          <span className="switch"/>智能降噪
        </button>
        <i className="divider" />
        <span className="line-count" title={entry.name}>{(entry.name && !expanded) ? <span className="filename">{entry.name} · </span> : null}共 {length.toLocaleString()} 行</span>
        <button className="btn primary analyze" disabled={busy || !entry.raw.trim()} onClick={p.onStart} title="开始分析 (Ctrl + Enter)">
          {busy ? <LoaderCircle className="spin" /> : <Sparkles />} {busy ? '分析中' : '开始分析'}
          <kbd aria-hidden="true">{navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'} ↵</kbd>
        </button>
      </footer>
      {dragging && <div className="drop-overlay"><FileUp size={35} />松开以导入日志文件</div>}
    </section>
  )
}
