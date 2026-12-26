FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html game.js /usr/share/nginx/html/

RUN chmod 644 /etc/nginx/conf.d/default.conf \
    /usr/share/nginx/html/index.html \
    /usr/share/nginx/html/game.js

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget -qO- http://127.0.0.1/health >/dev/null || exit 1
