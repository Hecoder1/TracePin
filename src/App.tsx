import { useEffect, useRef, useState } from 'react'
import { BookOpen, CircleCheck, CircleAlert, History, LayoutDashboard, Moon, Plus, Settings, ShieldCheck, Sun, X } from 'lucide-react'
import { analyzeLog, type Analysis } from './analysis'
import { getExcerpt, PREFS, readStore, STORAGE, updateHistory, validate, type Entry, type Options, type RecordEntry, type Report } from './core'
import { Dialogs, ExamplesMenu, HistoryList, type Modal } from './Dialogs'
import Editor from './Editor'
import { examples } from './examples'
import ReportPanel from './ReportPanel'

const keyStorage = 'tracepin.deepseek.session'
const initial = examples[0]
const defaults: Options = { dark: false, filter: true, wrap: matchMedia('(max-width: 600px)').matches, remember: false }

export default function App() {
  const [options, setOptions] = useState(() => ({ ...defaults, ...readStore(PREFS, defaults) }))
  const [history, setHistory] = useState<RecordEntry[]>(() => options.remember ? readStore(STORAGE, []) : [])
  const [historyPage, setHistoryPage] = useState(false)
  const [modal, setModal] = useState<Modal>(null)
  const [entry, setEntry] = useState<Entry>({ raw: initial.raw, time: 0, sample: initial.id })
  const [result, setResult] = useState<Analysis | null>(() => analyzeLog(initial.raw))
  const [expanded, setExpanded] = useState(false)
  const [editing, setEditing] = useState(false)
  const [reading, setReading] = useState(false)
  const [loading, setLoading] = useState(false)
  const [apiKey, setApiKey] = useState(() => {
    try { return sessionStorage.getItem(keyStorage) || '' } catch { return '' }
  })
  const [excerpt, setExcerpt] = useState<{number: number; text: string}[]>([])
  const [toast, setToast] = useState<{text: string; error: boolean} | null>(null)
  const [jump, setJump] = useState(0)
  const [focus, setFocus] = useState(0)
  const timer = useRef<number | undefined>(undefined)
  const controller = useRef<AbortController | null>(null)
  const worker = useRef<Worker | null>(null)

  function notify(text: string, error = false) {
    window.clearTimeout(timer.current)
    setToast({text, error})
    timer.current = window.setTimeout(() => setToast(null), error ? 5000 : 2300)
  }

  useEffect(() => {
    document.documentElement.dataset.theme = options.dark ? 'dark' : 'light'
    try {
      localStorage.setItem(PREFS, JSON.stringify(options))
    } catch { /* Private browsing may disable storage. */ }
  }, [options])
  useEffect(() => {
    try {
      if (options.remember) localStorage.setItem(STORAGE, JSON.stringify(history))
      else localStorage.removeItem(STORAGE)
    } catch {
      if (options.remember) notify('浏览器存储空间不足或不可用，记录仅在当前页面保留', true)
    }
  }, [history, options.remember])

  function saveKey(value: string) {
    setApiKey(value)
    try {
      if (value) sessionStorage.setItem(keyStorage, value)
      else sessionStorage.removeItem(keyStorage)
      return true
    } catch {
      return false
    }
  }

  function stop() {
    controller.current?.abort()
    controller.current = null
    worker.current?.terminate()
    worker.current = null
    setReading(false)
    setLoading(false)
  }

  function analyze(next: Entry, manual = false) {
    const error = validate(next.raw)
    if (error) return notify(error, true)
    stop()
    setEntry(next)
    setExpanded(false)
    setHistoryPage(false)
    setEditing(false)
    setJump(0)
    setResult(null)
    setReading(true)
    const job = new Worker(new URL('./analyze.worker.ts', import.meta.url), {type: 'module'})
    worker.current = job
    job.onmessage = (event: MessageEvent<Analysis>) => {
      if (job !== worker.current) return
      job.terminate()
      worker.current = null
      setReading(false)
      setResult(event.data)
      if (manual) notify(event.data.rootLine ? '已定位到第 ' + event.data.rootLine + ' 行' : '本地分析完成')
      if (!next.sample) setHistory(prev => updateHistory(prev, next, event.data))
    }
    job.onerror = () => {
      stop()
      setEditing(true)
      notify('分析失败，日志已保留，请精简后再试', true)
    }
    job.postMessage(next.raw)
  }

  function start() {
    analyze({ ...entry, ai: undefined, time: Date.now() }, true)
  }

  function clear() {
    stop()
    setEntry({ raw: '', time: Date.now() })
    setResult(null)
    setHistoryPage(false)
    setEditing(true)
    setFocus(v => v + 1)
  }

  function chooseExample(id: string) {
    const sample = examples.find(item => item.id === id)!
    analyze({ raw: sample.raw, sample: id, time: Date.now() })
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value)
      notify(label + '已复制')
      return true
    } catch {
      notify('无法写入剪贴板，请允许浏览器访问剪贴板后重试', true)
      return false
    }
  }
  async function importFile(file: File) {
    if (file.size > 5_242_880) return notify('文件超过 5 MB，请截取出错时段再试', true)
    try {
      analyze({raw: await file.text(), name: file.name, time: Date.now()})
    } catch {
      notify('文件读取失败，请选择有效的文本日志', true)
    }
  }
  async function pasteButton() {
    try {
      analyze({ raw: await navigator.clipboard.readText(), time: Date.now() })
    } catch {
      notify('无法读取剪贴板，请在输入区使用 Ctrl / ⌘ + V 粘贴', true)
    }
  }

  async function send() {
    if (!result || !excerpt.length || !apiKey) return
    setModal(null)
    setExcerpt([])
    setLoading(true)
    const request = new AbortController()
    controller.current = request
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
        body: JSON.stringify({lines: excerpt}), signal: request.signal,
      })
      const data = await res.json()
      if (request.signal.aborted) return
      if (!res.ok) return notify(data.error || 'AI 分析未完成，请稍后重试', true)
      const next: Entry = { ...entry, ai: data as Report, time: Date.now() }
      setEntry(next)
      if (!entry.sample) setHistory(prev => updateHistory(prev, next, result))
      setJump(jump + 1)
    } catch {
      if (!request.signal.aborted) notify('暂时无法连接 AI 服务，已保留本地结果', true)
    } finally {
      if (controller.current === request) {
        setLoading(false)
        controller.current = null
      }
    }
  }

  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      if (modal || historyPage) return
      if (event.clipboardData?.files.length) {
        event.preventDefault()
        void importFile(event.clipboardData.files[0])
        return
      }
      let raw = event.clipboardData?.getData('text/plain')
      if (!raw) return
      event.preventDefault()
      const input = event.target
      if (editing && input instanceof HTMLTextAreaElement && !entry.sample) {
        raw = entry.raw.slice(0, input.selectionStart) + raw + entry.raw.slice(input.selectionEnd)
      }
      analyze({raw, time: Date.now()})
    }
    const keys = (event: KeyboardEvent) => {
      if (modal || historyPage) return
      if (event.key === 'Escape') setExpanded(false)
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !reading) {
        event.preventDefault()
        start()
      }
    }
    window.addEventListener('paste', paste)
    window.addEventListener('keydown', keys)
    return () => {
      window.removeEventListener('paste', paste)
      window.removeEventListener('keydown', keys)
    }
  })
  useEffect(() => {
    if (!expanded) return
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [expanded])
  const toggle = (name: keyof Options) => setOptions(prev => ({...prev, [name]: !prev[name]}))
  const themeLabel = options.dark ? '切换到浅色模式' : '切换到深色模式'

  return <>
    <header className="site-head">
      <div className="container head-inner">
        <button className="brand" onClick={() => setHistoryPage(false)}><img src="/tracepin.svg" alt=""/>TracePin</button>
        <nav>
          <button aria-current={!historyPage ? 'page' : undefined} onClick={() => setHistoryPage(false)}><LayoutDashboard/>工作台</button>
          <button aria-current={historyPage ? 'page' : undefined} onClick={() => setHistoryPage(true)}><History/>历史记录</button>
        </nav>
        <div className="utilities">
          <button className="text-tool" title="使用指南" aria-label="使用指南" onClick={() => setModal('guide')}><BookOpen/><span>使用指南</span></button>
          <i className="divider"/>
          <button className="icon-button" aria-label={themeLabel} title={themeLabel} onClick={() => toggle('dark')}>{options.dark ? <Sun/> : <Moon/>}</button>
          <button className="icon-button" aria-label="偏好设置" title="偏好设置" onClick={() => setModal('settings')}><Settings/></button>
        </div>
      </div>
    </header>
    <main className="container">
      <section className="intro">
        <div>
          <h1>{historyPage ? '历史记录' : '日志智能定位器'}</h1>
          <p>{historyPage ? '查看和管理最近的分析结果。' : '粘贴报错堆栈或容器日志，自动降噪并快速定位根因。'}</p>
        </div>
        <div className="actions">
          {!historyPage && <ExamplesMenu current={entry.sample} select={chooseExample}/>}
          <button className="btn primary" onClick={clear}><Plus />新建分析</button>
        </div>
      </section>
      {historyPage ? <HistoryList items={history} remember={options.remember} clear={() => setModal('clear')}
        remove={time => setHistory(prev => prev.filter(h => h.time !== time))}
        restore={item => analyze({...item, time: Date.now()})} start={() => setHistoryPage(false)}/> :
      <>
        <div className="workspace">
          <Editor entry={entry} result={result} editing={editing} busy={reading}
            filter={options.filter} wrap={options.wrap} expanded={expanded} jump={jump} focus={focus}
            onExpand={() => setExpanded(!expanded)} onWrap={() => toggle('wrap')} onFilter={() => toggle('filter')}
            onEdit={raw => {
              stop()
              setEditing(true)
              if (raw !== entry.raw) {
                setResult(null)
                setEntry({raw, time: Date.now()})
              }
            }}
            onFile={importFile} onCopy={copy} onClear={clear} onPasteButton={pasteButton} onStart={start} />
          <ReportPanel local={result} ai={entry.ai} loading={loading} reading={reading} onCopy={copy}
            onJump={() => {
              setEditing(false)
              setJump(v => v + 1)
              document.querySelector('.editor')?.scrollIntoView({behavior: 'smooth', block: 'nearest'})
            }}
            cancel={stop} onLocal={() => {setEntry({...entry, ai: undefined}); setJump(v => v + 1)}}
            onAI={() => {if (result) {setExcerpt(getExcerpt(result)); setModal('ai')}}}/>
        </div>
        <div className="privacy"><ShieldCheck />默认在本地分析，日志不会自动上传</div>
      </>}
    </main>
    <Dialogs modal={modal} close={() => {setModal(null); setExcerpt([])}} clearHistory={() => {setHistory([]); setModal(null)}}
      options={options} update={toggle} available={!!apiKey} saveKey={saveKey} configure={() => setModal('settings')} excerpt={excerpt} send={send} />
    {toast && <div className={'toast' + (toast.error ? ' error' : '')} role="status">
      {toast.error ? <CircleAlert/> : <CircleCheck/>}{toast.text}
      <button onClick={() => setToast(null)} aria-label="关闭提示"><X size={15}/></button>
    </div>}
  </>
}
