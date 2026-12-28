import { useEffect, useRef, type ReactNode } from 'react'
import { BookOpen, Check, ChevronDown, FileCode2, FileText, History, Search, Settings, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { examples } from './examples'
import type { Options, RecordEntry } from './core'

export type Modal = 'guide' | 'settings' | 'ai' | 'clear' | null

function Dialog({children, title, icon, close}: { children: ReactNode; title: string; icon: ReactNode; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
    const el = dialog.current
    return () => el?.close()
  }, [])
  return <dialog ref={dialog} aria-labelledby="dialog-title"
    onCancel={e => { e.preventDefault(); close() }}
    onClick={e => {if (e.target === e.currentTarget) close()}}>
    <div className="dialog-body">
      <header><h2 id="dialog-title">{icon}{title}</h2>
        <button className="icon-button" onClick={close} aria-label="关闭"><X size={19}/></button>
      </header>
      {children}
    </div>
  </dialog>
}

function KeySettings({ available, saveKey }: { available: boolean; saveKey: (key: string) => boolean }) {
  const [draft, setDraft] = useState('')
  const [message, setMessage] = useState('')
  const value = draft.trim()
  function save(key: string) {
    if (key && !/^[\x21-\x7e]{1,512}$/.test(key)) {
      setMessage('密钥格式有误，请检查是否含有空格或非英文字符。')
      return
    }
    const stored = saveKey(key)
    setDraft('')
    setMessage(stored ? (key ? '已保存，首次分析时验证密钥。' : '密钥已清除。')
      : (key ? '浏览器存储不可用，密钥仅在刷新前有效。' : '请关闭此标签页以彻底清除密钥。'))
  }
  return <section className="model-section">
    <h3><label htmlFor="deepseek-key">DeepSeek API Key</label></h3>
    <p className={'model-info' + (available ? ' available' : '')} role="status"><span/>
      {message || (available ? '已配置，可输入新密钥替换。' : '尚未配置，仍可使用本地分析。')}
    </p>
    <div className="key-input">
      <input id="deepseek-key" type="password" autoComplete="off" spellCheck={false}
        value={draft} placeholder={available ? '输入新密钥' : '输入你的 API Key'}
        onChange={e => {setDraft(e.target.value); setMessage('')}}
        onKeyDown={e => { if (e.key === 'Enter' && value) save(value) }}/>
      <button className="btn primary" disabled={!value} onClick={() => save(value)}>保存</button>
      {available && <button className="text-tool" onClick={() => save('')}>清除密钥</button>}
    </div>
    <p>密钥保存在当前标签页。确认发送时，网站通过 Cloudflare Pages 函数或本地服务将请求转发给 DeepSeek。应用不会在服务端保存密钥。</p>
  </section>
}

export function Dialogs({modal, close, clearHistory, options, update, available, saveKey, configure, excerpt, send}: {
  modal: Modal; close: () => void; clearHistory: () => void
  options: Options; update: (key: keyof Options) => void; available: boolean
  saveKey: (key: string) => boolean; configure: () => void
  excerpt: {number: number; text: string}[]; send: () => void
}) {
  if (!modal) return null
  if (modal === 'guide') return <Dialog title="使用指南" icon={<BookOpen />} close={close}>
    <div className="guide">
      <h3>导入日志</h3>
      <p>在工作台直接粘贴即可替换示例并自动分析。也可以拖入 UTF-8 文本文件，单次支持 5 MB、最多 10 万行。</p>
      <h3>定位与复查</h3>
      <p>智能降噪会折叠连续的普通日志、重复信息和部分框架调用栈。展开折叠行可查看原文。点击报告中的行号可定位高亮行，双击日志可以编辑。</p>
      <h3>本地分析与 AI 深度分析</h3>
      <p>本地分析根据错误特征和调用链标出最可能的一处根因。AI 深度分析会在你确认后将预览片段发送到 DeepSeek。两种结果都需要结合实际环境验证。</p>
      <h3>复制和分享</h3>
      <p>复制报告时会尝试遮盖根因行中的密码、令牌等信息。复制原始日志会保留全部内容。发送或分享前请再次检查敏感信息。</p>
      <h3>快捷键</h3>
      <div className="shortcut">粘贴日志<kbd>Ctrl / ⌘ + V</kbd></div>
      <div className="shortcut">开始分析<kbd>Ctrl / ⌘ + Enter</kbd></div>
      <div className="shortcut">关闭弹窗或退出全屏<kbd>Esc</kbd></div>
    </div>
  </Dialog>
  if (modal === 'settings') return <Dialog title="偏好设置" icon={<Settings />} close={close}>
    {([
      ['filter', '智能降噪', '自动折叠不影响故障判断的日志。'],
      ['wrap', '自动换行', '过长的日志行按窗口宽度换行显示。'],
      ['dark', '深色模式', '使用深色工作台。'],
      ['remember', '在本机保存历史记录', '开启后将原始日志和分析记录保存在此浏览器，最多 20 条。关闭后移除持久化记录，仅保留在当前页面。'],
    ] as const).map(([key, label, note]) => <button className="option-row" key={key}
        onClick={() => update(key)} role="switch" aria-checked={options[key]}>
      <span><b>{label}</b><small>{note}</small></span><span className="switch"/>
    </button>)}
    <KeySettings available={available} saveKey={saveKey} />
  </Dialog>
  if (modal === 'clear') return <Dialog title="清空历史记录" icon={<Trash2 />} close={close}>
    <p>将删除本浏览器中保存的全部分析记录，当前工作台内容会保留。</p>
    <div className="dialog-actions"><button className="btn" onClick={close}>取消</button>
      <button className="btn danger" onClick={clearHistory}>确认清空</button></div>
  </Dialog>
  return <Dialog title="AI 深度分析" icon={<Sparkles />} close={close}>
    <p>确认后，你的 API Key 和以下 {excerpt.length} 行日志将通过本站服务端转发给 DeepSeek，使用你的账户额度。已遮盖常见密钥和密码，请复核片段中是否还含有敏感信息。</p>
    <pre className="preview">{excerpt.map(({number, text}) => number + '  ' + text).join('\n')}</pre>
    {!available && <button className="text-tool configure" onClick={configure}><Settings />前往设置填写 DeepSeek API Key</button>}
    <div className="dialog-actions">
      <button className="btn" onClick={close}>取消</button>
      <button className="btn primary" onClick={send} disabled={!available || !excerpt.length}><Sparkles />确认并发送</button>
    </div>
  </Dialog>
}

export function ExamplesMenu({current, select}: {current?: string; select: (id: string) => void}) {
  const [open, setOpen] = useState(false)
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const click = (event: PointerEvent) => {
      if (!el.current?.contains(event.target as Node)) setOpen(false)
    }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', click)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', click)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  return <div className="examples" ref={el} onBlur={e => {if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)}}>
    <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}><FileCode2 />示例日志<ChevronDown size={15} /></button>
    {open && <div className="popup">
      {examples.map(ex => <button key={ex.id} onClick={() => {select(ex.id); setOpen(false)}}>
        <div>{ex.title}<small>{ex.language}</small></div>{current === ex.id && <Check size={17}/>}
      </button>)}
    </div>}
  </div>
}

export function HistoryList({items, remember, remove, restore, clear, start}: {
  items: RecordEntry[]; remember: boolean; remove: (time: number) => void
  restore: (item: RecordEntry) => void; clear: () => void; start: () => void
}) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const list = items.filter(entry => !query || [entry.title, entry.category, entry.name, entry.raw].some(t => t?.toLowerCase().includes(query)))
  return <section className="panel history-panel">
    <div className="history-header">
      <label className="search"><Search size={17} /><input type="search" aria-label="搜索历史记录" value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索标题、文件名或日志内容"/></label>
      <button className="text-tool" onClick={clear} disabled={!items.length}><Trash2/>清空记录</button>
    </div>
    {list.length ? list.map(item => <div key={item.time} className="history-item">
      <button onClick={() => restore(item)}>
        <FileText />
        <span>{item.title}<small>{item.name || item.category} · {item.ai ? 'AI 深度分析' : '本地分析'}</small></span>
        <time>{new Date(item.time).toLocaleString('zh-CN', {hour12: false})}</time>
      </button>
      <button className="icon-button" title="删除记录" aria-label="删除记录" onClick={() => remove(item.time)}><Trash2 size={17}/></button>
    </div>) : <div className="no-result"><div className="scan-icon"><History /></div>
      <h3>{query ? '没有匹配的记录' : '暂无分析记录'}</h3>
      <p>{query ? '换一个关键词试试。' : '粘贴或导入日志并完成分析后，可以在这里查看记录。'}</p>
      {!query && <button className="btn" onClick={start}>返回工作台</button>}</div>}
    <p className="retention"><ShieldCheck size={15} />{remember ? '历史记录仅保存在本机此浏览器中。' : '当前记录仅在本页面有效，刷新后清除。可在偏好设置中开启本机保存。'}</p>
  </section>
}
