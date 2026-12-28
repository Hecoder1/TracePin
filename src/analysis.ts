export type Level = 'ERROR' | 'WARN' | 'INFO' | 'DEBUG' | 'TRACE' | 'OTHER'

export interface LogLine {
  number: number
  text: string
  level: Level
  noise: boolean
}

export interface Analysis {
  lines: LogLine[]
  rootLine: number | null
  relatedLines: number[]
  title: string
  explanation: string
  steps: string[]
  category: string
  confidence: 'high' | 'medium' | 'low'
}

type Diagnosis = Pick<Analysis, 'title' | 'category' | 'explanation' | 'steps'>
type Rule = [pattern: RegExp, diagnosis: Diagnosis, weight?: number]

function diagnosis(category: string, title: string, explanation: string, ...steps: [string, string, string]): Diagnosis {
  return { category, title, explanation, steps }
}

// Specific causes take precedence over symptoms such as a failed probe or a restart.
const refused = /\bECONNREFUSED\b|connection (?:was |to \S+ )?refused|拒绝连接|连接被拒绝/i
const rules: Rule[] = [
  [/\b(?:OOMKilled|OutOfMemoryError|MemoryError|ENOMEM)\b|out of memory|cannot allocate memory|memory limit exceeded|内存不足|内存溢出/i,
    diagnosis('内存', '进程内存不足', '进程分配内存失败或被系统因内存不足终止，可能与内存上限、负载峰值或持续增长的内存占用有关。',
      '核对内存限制：对照异常时间查看进程内存峰值、容器内存限制和 OOM 事件。',
      '排查负载峰值：检查近期请求量、批处理大小和缓存增长，确认是否出现突发分配。',
      '分析内存增长：对比多次内存快照，区分持续泄漏与容量不足。')],
  [/\bENOSPC\b|no space left on device|disk (?:is )?full|disk quota exceeded|磁盘空间不足/i,
    diagnosis('存储', '磁盘空间或配额不足', '系统无法继续分配存储空间。可用容量、文件节点或用户配额都可能耗尽。',
      '查看空间占用：检查报错路径实际挂载的卷，分别用 `df -h` 和 `df -i` 查看容量与文件节点。',
      '定位增长来源：排查日志增长、临时文件和容器临时存储配额。',
      '恢复写入能力：确认数据保留要求后安排归档或扩容，再验证写入。')],
  [/\bEADDRINUSE\b|address already in use|port \d+ (?:is |was )?already (?:in use|allocated)|端口.{0,12}被占用/i,
    diagnosis('网络', '监听端口已被占用', '服务绑定地址时发生冲突，常见于重复启动或多个实例使用了相同的宿主机端口。',
      '确认冲突地址：从报错行确认监听的 IP、端口和协议。',
      '定位占用进程：用 `ss -lntp` 或 `netstat -ano` 确认端口所属进程。',
      '核对端口映射：核对实例数量和端口映射，消除冲突后检查服务是否正常监听。')],
  [/\b(?:ENOTFOUND|EAI_AGAIN|UnknownHostException|NXDOMAIN)\b|name or service not known|no such host|temporary failure in name resolution|getaddrinfo failed|could not (?:resolve|translate) host|域名解析失败/i,
    diagnosis('网络', '目标主机名解析失败', '客户端无法把目标主机名解析为可用地址，连接可能在 DNS 查询阶段就已中断。',
      '核对主机名：检查配置中的主机名拼写、环境变量和服务所在的命名空间。',
      '验证域名解析：从出错的进程或容器内用 `nslookup` 查询该主机名。',
      '检查 DNS 配置：检查 DNS 服务可用性、搜索域和近期服务发现变更。')],
  [refused,
    diagnosis('网络', '目标服务拒绝连接', '客户端收到连接拒绝，常见原因是目标端口没有服务监听、地址配置错误或访问被主动拒绝。',
      '核对连接地址：核对目标服务的主机名和端口，检查容器中的 `localhost` 是否指向预期实例。',
      '确认服务状态：查看目标服务的启动状态、监听地址和端口映射。',
      '检查网络策略：从报错进程所在环境验证端口连通性，再检查防火墙与网络策略。')],
  [/\b(?:ECONNRESET|EPIPE)\b|connection reset by peer|broken pipe|socket hang up/i,
    diagnosis('网络', '连接意外中断', '连接在读写过程中被关闭，可能与上游重启、代理超时或复用失效的长连接有关。',
      '追踪请求：按时间和请求 ID 对照客户端、网关与上游日志。',
      '排查中断原因：检查上游重启记录、网络抖动和长连接空闲超时配置。',
      '检查连接池：验证连接池能否及时回收已关闭的连接。')],
  [/certificate (?:verify failed|has expired|is not yet valid)|\b(?:CERT_HAS_EXPIRED|SSLHandshakeException|CERTIFICATE_VERIFY_FAILED)\b|unable to verify the first certificate|x509:|PKIX path building failed|self.signed certificate/i,
    diagnosis('网络', 'TLS 握手或证书校验失败', '客户端未能与服务端建立可信的加密连接。',
      '核对证书信息：核对请求域名、系统时间和证书有效期。',
      '验证信任链：检查服务端返回的证书链以及客户端信任的根证书。',
      '确认握手要求：确认双方支持的 TLS 版本及是否要求客户端证书。')],
  [/too many (?:clients|connections)|remaining connection slots|connection is not available, request timed out|pool (?:is )?exhausted|pool timeout|queuepool limit/i,
    diagnosis('数据库', '数据库连接资源不足', '请求无法及时获得可用连接，可能是连接池耗尽或数据库已达到连接数上限。',
      '检查连接配额：对照连接池活跃连接数、等待数和数据库连接上限。',
      '排查连接占用：检查长事务、慢查询和异常路径是否遗漏连接释放。',
      '调整连接预算：按实例总数核算连接预算，再调整池大小或并发量。')],
  [/password authentication failed|access denied for user|login failed for user|no pg_hba\.conf entry|authentication failed for user|ORA-01017/i,
    diagnosis('数据库', '数据库身份验证失败', '数据库拒绝当前连接身份或来源，账号配置、凭据更新和访问规则都可能影响登录。',
      '核对连接账号：核对目标实例、数据库名和运行时实际使用的账号。',
      '检查凭据更新：检查凭据是否已轮换，确认配置或密钥挂载已更新。',
      '确认访问规则：对照数据库日志检查来源地址限制和账号授权范围。')],
  [/deadlock (?:found|detected)|SQLSTATE\[?40P01|ORA-00060|lock wait timeout exceeded|检测到死锁/i,
    diagnosis('数据库', '数据库事务发生锁冲突', '事务在等待互斥资源时超时，或数据库检测到死锁并中止了事务。',
      '查找阻塞事务：查看数据库锁等待记录，确认参与竞争的事务和 SQL。',
      '核对加锁顺序：检查更新顺序、索引命中情况与事务持有锁的时间。',
      '优化事务范围：缩短事务范围，并确认失败事务是否适合安全重试。')],
  [/syntax error at or near|error in your SQL syntax|no such (?:table|column):|(?:relation|column|database|table) .{1,120} does(?:n't| not) exist|unknown column|ORA-00942/i,
    diagnosis('数据库', 'SQL 或数据库结构不匹配', '查询无法被当前数据库正确解析，或引用了不存在的对象。',
      '检查失败语句：检查失败语句中的表名、字段名和 SQL 方言。',
      '确认数据库环境：核对实际连接的库、默认 schema 和应用版本。',
      '核对迁移记录：确认目标环境已按顺序执行相应的数据库迁移。')],
  [/\b(?:MODULE_NOT_FOUND|ERR_MODULE_NOT_FOUND|ModuleNotFoundError|ImportError|ClassNotFoundException|NoClassDefFoundError)\b|cannot find (?:module|package)|no module named|cannot import name|cannot open shared object file/i,
    diagnosis('依赖', '运行时依赖加载失败', '运行环境无法找到或导入所需模块，常见原因是依赖未打包、版本不匹配或搜索路径配置错误。',
      '核对模块名称：核对缺失的模块名、导入路径和文件名大小写。',
      '检查依赖版本：在实际运行环境中确认依赖已安装，并对照锁文件检查版本。',
      '确认构建产物：检查构建产物、镜像复制步骤和运行时模块搜索路径。')],
  [/\b(?:EACCES|EPERM|PermissionError|AccessDeniedException)\b|permission denied|operation not permitted|read.only file system|权限不足/i,
    diagnosis('权限', '进程没有所需的访问权限', '系统拒绝当前进程的操作，可能与运行身份、文件权限或只读挂载有关。',
      '确定运行身份：定位失败的操作、目标资源和进程实际运行身份。',
      '查看资源权限：检查目录访问权限、文件所有者和卷挂载方式。',
      '核对授权策略：核对安全策略，按最小权限原则补齐必要授权。')],
  [/\b(?:ENOENT|FileNotFoundError|FileNotFoundException|NotADirectoryError)\b|no such file or directory|cannot find the (?:file|path) specified|找不到指定的文件/i,
    diagnosis('文件系统', '文件或目录不存在', '运行时无法在给定路径找到目标文件或目录。',
      '核对访问路径：根据工作目录还原实际访问路径，核对文件名和大小写。',
      '检查构建产物：检查构建产物是否包含所需文件。',
      '确认文件挂载：确认容器卷、配置文件和启动参数中的路径一致。')],
  [/\b(?:NullPointerException|NullReferenceException)\b|cannot (?:read|set) propert(?:y|ies) of (?:null|undefined)|['"]NoneType['"] object|null pointer dereference|nil pointer dereference|空指针/i,
    diagnosis('应用异常', '访问了空值或未定义对象', '代码尝试读取或操作一个不存在的对象，数据可能缺失或尚未初始化。',
      '定位代码位置：从堆栈中找到最靠近异常的业务代码文件和行号。',
      '追踪对象来源：追踪该对象的创建和赋值，核对请求参数、查询结果或异步返回值。',
      '补充边界处理：明确空值的处理方式，并为触发该异常的输入补充测试。')],
  [/\b(?:SyntaxError|JSONDecodeError|JsonParseException|ParserError)\b|unexpected token|unexpected end of JSON input|invalid character .{1,10} looking for beginning/i,
    diagnosis('应用异常', '代码或输入数据解析失败', '解析器读取到了不符合预期格式的内容，或输入在传输过程中被截断。',
      '定位解析位置：定位报错给出的文件、行列号或字符偏移量。',
      '检查输入内容：核对输入格式、编码、引号和括号是否完整。',
      '核对上游响应：若数据来自上游，确认响应状态、内容类型和实际返回体一致。')],
  [/\b(?:ErrImagePull|ImagePullBackOff)\b|failed to pull image|pull access denied/i,
    diagnosis('容器', '容器镜像拉取失败', '容器运行时没有成功获取指定镜像，工作负载可能尚未启动。',
      '核对镜像地址：查看 Pod 事件中的具体拉取错误，核对仓库地址、镜像名称与标签。',
      '检查拉取凭据：检查镜像仓库凭据及其所在命名空间。',
      '验证仓库访问：从目标节点验证仓库域名解析、网络连通性和证书。'), 65],
  [/\b(?:ETIMEDOUT|ESOCKETTIMEDOUT|TimeoutError|TimeoutException|SocketTimeoutException|DeadlineExceeded)\b|timed? out\b|context deadline exceeded|(?:read|connect(?:ion)?|request|gateway|upstream) timeout\b(?!\s*(?:[=:\d]|set\b|configured\b|is\b))|(?:连接|请求)超时(?!时间|设置|参数)/i,
    diagnosis('网络', '请求或连接超时', '操作未在预期时间内完成，需区分建立连接、等待响应和资源排队分别花费了多久。',
      '定位超时阶段：根据堆栈确定发生超时的阶段和目标服务。',
      '对照性能指标：对照同一时段的请求耗时、上游负载和连接池等待情况。',
      '检查超时配置：检查网络连通性和各层超时配置，确认延迟来源后再调整阈值。'), 70],
  [/\b(?:CrashLoopBackOff|Back-off restarting failed container)\b|(?:exited with (?:code|status)|exit code:?|exitCode["']?\s*:)\s*[1-9]\d*\b/i,
    diagnosis('容器', '进程异常退出', '日志记录了退出状态或重复重启现象，具体原因需要结合上一次进程退出前的日志判断。',
      '回看退出日志：查看上一实例的完整日志，重点检查退出前出现的首个异常。',
      '确认终止原因：核对退出码、终止信号、容器事件及资源限制。',
      '检查启动配置：检查启动命令、环境变量、依赖服务和健康检查配置。'), 32],
  [/\b(?:401 Unauthorized|403 Forbidden|invalid token|token (?:has )?expired|unauthorized access)\b/i,
    diagnosis('鉴权', '请求未通过身份或权限校验', '服务拒绝当前请求，可能与凭据缺失、过期或授权范围有关。',
      '核对认证方式：核对请求目标及认证方式，确认凭据已正确传递。',
      '检查令牌状态：检查令牌有效期、受众和服务端时间。',
      '确认授权范围：对照服务端拒绝记录与请求所需权限，避免输出完整凭据。'), 65],
  [/\b(?:429 Too Many Requests|rate limit exceeded)\b/i,
    diagnosis('限流', '请求触发限流', '服务接收的请求量超过当前允许的速率或配额。',
      '查看限流信息：查看响应中的重试时间与剩余配额。',
      '排查请求峰值：检查是否有并发峰值或异常重试循环。',
      '调整重试策略：限制并发，按服务提示使用带退避的重试。'), 65],
  [/\b5\d\d (?:internal server error|bad gateway|service unavailable|gateway time.out|gateway timeout)\b|(?:HTTP\/[\d.]+["']?|status(?:_?code)?["']?\s*[:=]?)\s*5\d\d\b|(?:readiness|liveness|startup) probe failed/i,
    diagnosis('服务', '服务响应异常', '日志显示服务端请求或健康检查失败，单凭响应状态还无法确定底层原因。',
      '定位服务端异常：通过请求时间和追踪 ID 查找服务端对应的异常堆栈。',
      '检查上游状态：检查上游实例的健康状态、重启记录和负载。',
      '核对网关配置：核对路由、探针路径和网关超时设置。'), 30],
]

const ansi = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]/g
const severity = /(?:^|[\s|[("<:=,【])(error|err|fatal|critical|crit|severe|panic|warn(?:ing)?|info(?:rmation)?|debug|trace|错误|异常|告警|警告|信息|调试)(?=$|[\s|\])">:,】：])/i
const cause = /caused by\s*:|root cause\s*:|(?:根本原因|根因)\s*[：:]/i
const exception = /\b([A-Za-z_]\w{0,70}(?:Error|Exception|Fault|Violation)|Exception|Error)(?=[:(\s]|$)/
const failure = /\b(?:failed to|unhandled rejection|unhandledpromiserejection|segmentation fault|traceback \(most recent call last\)|panic:|uncaught|assertion failed)|(?:错误|异常|失败)[：:]|(?:连接|请求|访问|启动|加载|操作|调用|执行|初始化)失败|致命错误|异常终止|进程崩溃/i
const benign = /(?:\b(?:no|without|0) errors?\b|\berrors? (?:rate|count)\s*[:=]?\s*0\b|\berrors?[:=]\s*(?:null|false|0)\b|(?:错误|失败|异常)数?\s*[:：=]\s*0\b)/i
const frame = /(?:^|[|\]]|(?:stdout|stderr) [FP])\s*(?:at\s+\S+|File ["'].{1,2048}["'], line \d+|\.{3} \d+ (?:more|common frames omitted))/
const libraryFrame = /\bat (?:java\.|java\.base\/|javax\.|jdk\.|sun\.|org\.(?:springframework|apache|hibernate|postgresql)\.|com\.zaxxer\.hikari\.|node:)|\(node:|[\\/]node_modules[\\/]|[\\/]site-packages[\\/]|\.{3} \d+ (?:more|common frames omitted)/
const healthy = /\b(?:heartbeat|healthcheck|healthz|readyz|keep-alive|ping|pong)\b|HTTP\/[\d.]+["']?\s*[23]\d\d\b|^\s*Normal\s+(?:Pulled|Started|Created|Scheduled)\b/i
const podDetail = /^\s*(?:Restart Count|Last State|memory):/i

function levelOf(value: unknown): Level {
  if (typeof value === 'number') {
    // Pino's numeric levels.
    return value >= 50 ? 'ERROR' : value >= 40 ? 'WARN' : value >= 30 ? 'INFO' : value >= 20 ? 'DEBUG' : 'TRACE'
  }
  const token = typeof value === 'string' && severity.exec(value)?.[1]?.toUpperCase()
  if (!token) return 'OTHER'
  if (token.startsWith('WARN') || token === '警告' || token === '告警') return 'WARN'
  if (token.startsWith('INFO') || token === '信息') return 'INFO'
  if (token === '调试') return 'DEBUG'
  if (token === 'DEBUG' || token === 'TRACE') return token
  return 'ERROR'
}

// Retain the original physical line for highlighting even when JSON embeds a multi-line stack.
function readEntry(text: string): { level: Level; message: string } {
  const start = text.indexOf('{')
  if (start >= 0 && start < 160 && text.trimEnd().endsWith('}')) {
    try {
      const entry = JSON.parse(text.slice(start))
      const err = entry.err ?? entry.error
      const parts = [text.slice(0, start), entry.message, entry.msg, entry.log, entry.body, entry.exception, entry.stack, entry.stacktrace,
        entry.reason, entry.code, entry['error.message'], entry['error.stack_trace'], err, err?.message,
        err?.stack, err?.stack_trace, err?.code, entry.state?.terminated?.reason, entry.lastState?.terminated?.reason]
      if (entry.exitCode != null) parts.push('exitCode: ' + entry.exitCode)
      if (entry.status != null) parts.push('status: ' + entry.status)
      const message = parts.filter(part => typeof part === 'string').join('\n')
      const level = levelOf(entry.level ?? entry.severity ?? entry['log.level'] ?? entry.levelname)
      return { message, level: level === 'OTHER' ? levelOf(message) : level }
    } catch {
      // Truncated or mixed-format records can still be read as plain text.
    }
  }
  return { level: levelOf(text), message: text }
}

function inspect(text: string) {
  const { message, level } = readEntry(text)
  const nested = cause.test(message)
  const isFrame = !nested && frame.test(message)
  const kind = !isFrame && exception.exec(message)?.[1]
  const rule = !isFrame && rules.find(([pattern]) => pattern.test(message))
  const harmless = benign.test(message)
  const explicit = level === 'ERROR' && !harmless
  const generic = !isFrame && !harmless && (kind || failure.test(message))
  const base = rule ? rule[2] ?? 90 : nested || generic ? 48 : explicit ? 24 : 0
  const score = base ? base + (nested ? 28 : 0) + (kind ? 6 : 0) + (explicit ? 3 : 0) : 0
  const inferred = score && level === 'OTHER' ? 'ERROR' : level
  const noise = !score && (!message.trim() || level === 'INFO' || level === 'DEBUG' || level === 'TRACE'
    || libraryFrame.test(message) || (level !== 'WARN' && healthy.test(message)))
  return { level: inferred, score, nested, noise, kind, rule }
}

function contextFor(lines: LogLine[], root: number) {
  const related: number[] = []
  // Look across long framework stacks for the outer exception and application frames.
  for (const direction of [-1, 1]) {
    let remaining = direction === -1 ? 5 : 3
    for (let offset = 1; remaining > 0 && offset <= 100; offset++) {
      const line = lines[root + offset * direction]
      if (!line) break
      if (line.noise) continue
      const sample = line.text.slice(0, 1024)
      const isFrame = frame.test(sample)
      if (offset > 6 && !isFrame && line.level !== 'ERROR') break
      if (line.level === 'ERROR' || isFrame || podDetail.test(sample) || (line.level === 'WARN' && offset <= 4)) {
        related.push(line.number)
        remaining--
      }
    }
  }
  return related.sort((a, b) => a - b)
}

function describe(signal: ReturnType<typeof inspect>, rootText: string, context: string): Diagnosis {
  if (signal.rule) {
    const detail = signal.rule[1]
    if (signal.rule[0] === refused && /\b(?:ioredis|redis)\b|:6379\b/i.test(context)) {
      const endpoint = /(?:\b[\d.]{7,15}|\blocalhost|\[::1\]):\d{1,5}\b/i.exec(rootText)?.[0]
      return diagnosis('网络', 'Redis 连接被拒绝',
        '应用连接 Redis' + (endpoint ? '（' + endpoint + '）' : ' ') + '时被拒绝。目标端口可能没有服务监听，或连接地址配置有误。',
        '检查 Redis 服务：执行 `redis-cli ping`，确认返回 `PONG`。',
        '核对连接配置：核对 `REDIS_HOST` 和 `REDIS_PORT` 的值。',
        '检查容器网络：如果应用和 Redis 在不同容器中，请确认它们网络互通，并用服务名代替 `127.0.0.1`。')
    }
    if (signal.rule[0] === refused && /\b(?:postgres(?:ql)?|mysql|mariadb|jdbc|database|hikari\w*|psqlexception)\b|数据库/i.test(context)) {
      const name = /postgres|PSQLException/i.test(context) ? 'PostgreSQL' : /mysql/i.test(context) ? 'MySQL' : '数据库'
      return diagnosis('数据库', name + (name === '数据库' ? '' : ' ') + '连接被拒绝',
        '应用尝试建立到' + (name === '数据库' ? '数据库' : ' ' + name + ' ') + '的 TCP 连接时被拒绝。通常需要先检查服务是否运行、地址是否正确以及端口是否开放。',
        '确认数据库状态：检查数据库实例或容器的运行状态，确认服务已启动并监听目标端口。',
        '核对连接配置：核对应用实际使用的数据库主机名、端口和环境变量，注意容器内 `localhost` 的指向。',
        '检查网络策略：从应用所在环境测试数据库端口连通性，检查端口映射、防火墙和网络策略。')
    }
    const missing = /No module named ['"]([\w.]{1,80})['"]/.exec(rootText)?.[1]
    if (missing) {
      return diagnosis('依赖', 'Python 缺少 ' + missing + ' 模块',
        '当前 Python 解释器找不到模块 ' + missing + '，可能是依赖未安装、环境不一致或项目路径配置有误。',
        '检查运行环境：用 `python -m pip list` 检查依赖，确认解释器与应用启动时一致。',
        '核对项目依赖：检查 `requirements.txt` 或 `pyproject.toml` 是否声明了对应的依赖包。',
        '验证模块路径：在相同环境中复现导入，检查包名、工作目录和 `PYTHONPATH`。')
    }
    if (/\bOOMKilled\b/i.test(rootText)) {
      return diagnosis('内存', '容器因内存不足被终止',
        '容器的终止原因为 OOMKilled。需区分容器超过自身内存上限，还是节点整体内存不足。',
        '查看终止事件：检查容器退出码和系统事件。使用 Kubernetes 时可运行 `kubectl describe pod`。',
        '核对内存限制：对照故障时的内存峰值与 `limits.memory`，同时检查节点内存压力。',
        '分析内存增长：排查并发峰值、批处理任务和持续上升的内存占用。')
    }
    return detail
  }
  const specific = signal.kind && !['Error', 'Exception'].includes(signal.kind)
  return diagnosis('应用异常', specific ? '检测到 ' + signal.kind : '检测到异常日志',
    '这条记录是当前片段中较明确的异常线索，仍需结合调用位置和上下文确认原因。',
    '补齐调用链：根据时间戳或请求 ID 查找同一次调用的完整日志。',
    '定位业务代码：从异常堆栈中定位最近的业务代码，检查输入和依赖的返回值。',
    '核对近期变更：对照最近的发布、配置变更和服务状态，缩小问题范围。')
}

export function analyzeLog(raw: string): Analysis {
  const lines: LogLine[] = []
  const seen = new Set<string>()
  let best: ReturnType<typeof inspect> | undefined
  let root = -1
  for (const source of raw ? raw.split(/\r\n?|\n/) : []) {
    const text = source.replace(ansi, '')
    const signal = inspect(text)
    const line: LogLine = { number: lines.length + 1, text, level: signal.level, noise: signal.noise }
    if (!line.noise && text.length <= 2048) {
      const key = text.replace(/^\s*(?:\d{4}-\d\d-\d\d[T ])?\d\d:\d\d:\d\d(?:[.,]\d+)?Z?\s*/, '')
      if (seen.has(key)) line.noise = true
      else seen.add(key)
    }
    // Keep the first occurrence of repeated errors, but prefer the deepest nested cause.
    if (signal.score && (!best || signal.score > best.score || (signal.nested && signal.score === best.score && !line.noise))) {
      root = lines.length
      best = signal
    }
    lines.push(line)
  }

  if (!best) {
    const warning = lines.some(line => line.level === 'WARN')
    return {
      lines, rootLine: null, relatedLines: [], confidence: 'low',
      ...diagnosis(warning ? '告警' : '未定位', warning ? '发现告警，未定位到明确错误' : '未发现明确的错误',
        '当前片段缺少足以判断根因的异常信息。',
        '补充异常日志：补充问题发生前后的日志，包含完整的异常堆栈或退出状态。',
        '核对日志来源：核对请求 ID、时间范围和服务实例，确认日志来自发生故障的进程。',
        '检查运行状态：查看进程重启、资源使用和依赖服务的监控记录。'),
    }
  }

  const rootLine = root + 1
  lines[root]!.noise = false
  const relatedLines = contextFor(lines, root)
  const context = [...relatedLines, rootLine].map(n => lines[n - 1]!.text.slice(0, 2048)).join('\n')
  const confidence = best.rule && (best.rule[2] ?? 90) >= 90 ? 'high' : best.score >= 45 ? 'medium' : 'low'
  return { lines, rootLine, relatedLines, confidence, ...describe(best, lines[root]!.text.slice(0, 4096), context) }
}
