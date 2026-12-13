# Dockerfile — first attempt: it works, but it is big and slow to rebuild.
FROM node:24
WORKDIR /app
COPY . .
RUN npm ci
RUN mkdir -p out && for f in src/*.md; do \
      node tools/build.js "$f" "out/$(basename "$f" .md).html"; \
    done
CMD ["node", "tools/server.js"]
