export const examples = [
  {
    id: 'redis',
    title: 'Redis 连接失败',
    language: 'Node.js',
    raw: `10:24:01.032  INFO   [App] Starting application...
10:24:01.145  INFO   [App] Environment: production
10:24:01.258  INFO   [Database] PostgreSQL connected
10:24:01.307  DEBUG  [Config] Loaded cache settings
10:24:01.319  DEBUG  [Routes] Registering endpoints
10:24:01.320  DEBUG  [Routes] GET /api/users
10:24:01.321  DEBUG  [Routes] POST /api/users
10:24:01.322  DEBUG  [Routes] GET /api/orders
10:24:01.323  DEBUG  [Routes] POST /api/orders
10:24:01.324  DEBUG  [Routes] GET /api/products
10:24:01.325  DEBUG  [Routes] GET /api/stats
10:24:01.326  DEBUG  [Routes] GET /health
10:24:01.330  DEBUG  [Routes] Registered 7 routes
10:24:01.388  DEBUG  [App] Initializing middleware
10:24:01.405  DEBUG  [App] Middleware ready
10:24:01.512  INFO   [Redis] Connecting to 127.0.0.1:6379
10:24:01.518  WARN   [Redis] Connection failed, retrying (1/3)
10:24:02.523  WARN   [Redis] Connection failed, retrying (2/3)
10:24:03.528  WARN   [Redis] Connection failed, retrying (3/3)
10:24:04.533  ERROR  [Redis] Failed to connect to Redis
Error: connect ECONNREFUSED 127.0.0.1:6379
    at TCPConnectWrap.afterConnect (node:net:1607:16)
    at RedisConnector.connect (src/redis/client.ts:42:11)
    at async CacheService.init (src/services/cache.ts:28:5)
    at async bootstrap (src/main.ts:15:3)
10:24:04.537  DEBUG  [App] Releasing resource locks
10:24:04.538  DEBUG  [App] Stopping background tasks
10:24:04.539  DEBUG  [Metrics] Flushing metrics
10:24:04.540  DEBUG  [Metrics] Stopped
10:24:04.541  DEBUG  [Database] Disconnecting...
10:24:04.543  DEBUG  [Database] Pool closed
10:24:04.544  DEBUG  [App] Cleanup finished
10:24:04.545  ERROR  [App] Application startup failed
10:24:04.548  INFO   [App] Process exited with code 1`,
  },
  {
    id: 'postgres',
    title: '数据库连接异常',
    language: 'Java',
    raw: `11:08:14.240 INFO  [main] Starting OrderService using Java 21
11:08:14.278 DEBUG [main] Active profile: dev
11:08:14.408 INFO  [main] HikariPool-1 - Starting...
11:08:15.504 ERROR [main] HikariPool-1 - Exception during pool initialization.
org.postgresql.util.PSQLException: Connection to db:5432 refused. Check that the hostname and port are correct.
    at org.postgresql.core.v3.ConnectionFactoryImpl.openConnectionImpl(ConnectionFactoryImpl.java:342)
    at org.postgresql.core.ConnectionFactory.openConnection(ConnectionFactory.java:54)
    at org.postgresql.jdbc.PgConnection.<init>(PgConnection.java:263)
    at org.postgresql.Driver.makeConnection(Driver.java:446)
    at com.zaxxer.hikari.pool.HikariPool.createPoolEntry(HikariPool.java:470)
    at com.example.orders.OrderService.main(OrderService.java:15)
Caused by: java.net.ConnectException: Connection refused
    at java.base/sun.nio.ch.Net.pollConnect(Native Method)
    at java.base/sun.nio.ch.NioSocketImpl.timedFinishConnect(NioSocketImpl.java:542)
    at java.base/java.net.Socket.connect(Socket.java:633)
    ... 14 more
11:08:15.540 ERROR [main] Application run failed`,
  },
  {
    id: 'python',
    title: '依赖模块缺失',
    language: 'Python',
    raw: `[2026-10-23 09:00:00] [1] [INFO] Starting gunicorn 23.0.0
[2026-10-23 09:00:00] [1] [INFO] Listening at: http://0.0.0.0:8000
[2026-10-23 09:00:01] [9] [INFO] Booting worker with pid: 9
[2026-10-23 09:00:01] [9] [ERROR] Exception in worker process
Traceback (most recent call last):
  File "/app/main.py", line 3, in <module>
    from app.api import router
  File "/app/api.py", line 5, in <module>
    from app.client import fetch_data
  File "/app/client.py", line 2, in <module>
    import requests
ModuleNotFoundError: No module named 'requests'
[2026-10-23 09:00:02] [9] [INFO] Worker exiting (pid: 9)
[2026-10-23 09:00:02] [1] [ERROR] Worker failed to boot.`,
  },
  {
    id: 'k8s',
    title: '容器内存超限',
    language: 'Kubernetes',
    raw: `Name:             worker-786dfbdd9b-pv9fk
Namespace:        production
Containers:
  worker:
    Image:        worker:2.7.1
    State:        Waiting
      Reason:     CrashLoopBackOff
    Last State:   Terminated
      Reason:     OOMKilled
      Exit Code:  137
    Ready:        False
    Restart Count: 6
    Limits:
      memory:     256Mi
    Requests:
      memory:     128Mi
Events:
  Normal   Pulled   2m    kubelet  Container image already present on machine
  Normal   Started  2m    kubelet  Started container worker
  Warning  BackOff  9s    kubelet  Back-off restarting failed container worker`,
  },
]
