import { ArrowRight, CircleAlert, CircleCheck, Copy, Crosshair, Lightbulb, LoaderCircle, ScanLine, Sparkles, Undo2 } from 'lucide-react'
import type { Analysis } from './analysis'
import { reportText, type Report } from './core'

function format(text: string) {
  return text.split(/(`[^`]+`|\b\d{1,3}(?:\.\d{1,3}){3}:\d+\b)/g).map((part, index) =>
    index % 2 ? <code key={index}>{part.replace(/^`|`$/g, '')}</code> : part)
}

type Props = {
  local: Analysis | null
  ai?: Report
  loading: boolean
  reading: boolean
  onCopy: (value: string, label: string) => void
  onAI: () => void
  onLocal: () => void
  onJump: () => void
  cancel: () => void
}

export default function ReportPanel({local, ai, loading, reading, onCopy, onAI, onLocal, onJump, cancel}: Props) {
  const r = ai || local
  return <section className="panel report" aria-label="分析结果">
    <header className="panel-head">
      <h2><Sparkles size={21} className="sparkles" />分析结果</h2>
      <button className="text-tool copy-report" disabled={!local || !r}
        onClick={() => local && r && onCopy(reportText(r, local.lines), '分析报告')}><Copy />复制报告</button>
    </header>
    {r ? <>
      <div key={(ai ? 'ai' : 'local') + r.title} className="report-scroll">
        <div className={'diagnosis' + (!r.rootLine ? ' unresolved' : '')}>
          <div className="diagnosis-heading">
            <CircleAlert size={21} className="alert-icon" />
            <h3>{r.title}</h3>
            {r.rootLine && <button className="line-link" title="跳转到根因行" onClick={onJump}><Crosshair size={14} />第 {r.rootLine} 行</button>}
          </div>
          <p>{format(r.explanation)}</p>
        </div>
        <h3 className="advice-title"><Lightbulb size={20} />排查建议</h3>
        <ol className="steps">
          {r.steps.map((step, index) => {
            const parts = /^(.{1,28}?)[：:]\s*(.+)$/.exec(step)
            return <li key={index}>
              <div className="step-number">{index + 1}</div>
              <div>
                {parts && <h4>{parts[1]}</h4>}
                <p>{format(parts?.[2] || step)}</p>
              </div>
            </li>
          })}
        </ol>
      </div>
      <footer className="report-footer">
        {loading ? <>
          <span className="completion"><LoaderCircle className="spin" />AI 正在分析…</span>
          <button onClick={cancel} className="btn">取消</button>
        </> : <>
          <span className="completion"><CircleCheck />{ai ? 'AI 深度分析完成' : '本地分析完成'}</span>
          {ai ? <button className="btn ai-btn" onClick={onLocal}><Undo2 />查看本地结果</button> :
            <button className="btn ai-btn" onClick={onAI}><Sparkles />AI 深度分析<ArrowRight /></button>}
        </>}
      </footer>
    </> : <div className="no-result">
      <div className="scan-icon">{reading ? <LoaderCircle className="spin" /> : <ScanLine />}</div>
      <h3>{reading ? '正在分析日志' : '等待分析'}</h3>
      <p>{reading ? '正在过滤干扰信息并定位异常行…' : '粘贴或导入日志后，根因和排查建议将显示在这里。'}</p>
    </div>}
  </section>
}
