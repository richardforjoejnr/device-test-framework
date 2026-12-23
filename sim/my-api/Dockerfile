# Stand-in for an application service on the device: answers /healthz and logs one JSON line per request
FROM nginx:1.27-alpine
RUN printf '%s\n' \
  'log_format json escape=json '"'"'{"time":$msec,"level":30,"msg":"$request","status":$status}'"'"';' \
  'server {' \
  '  listen 80;' \
  '  access_log /dev/stdout json;' \
  '  location = /healthz { default_type application/json; return 200 '"'"'{"status":"ok","version":"2.5.0"}'"'"'; }' \
  '  location / { default_type application/json; return 200 '"'"'{"service":"my-api"}'"'"'; }' \
  '}' > /etc/nginx/conf.d/default.conf
