# Programme de lecture du texte des fichiers (recherche plein texte et OCR).
# Tourne à côté de l'application, avec la clé secrète, sans port ouvert.
FROM node:24-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends poppler-utils unzip tesseract-ocr tesseract-ocr-fra tesseract-ocr-eng \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN echo '{"private":true,"type":"module"}' > package.json \
 && npm install --no-audit --no-fund @supabase/supabase-js@2.120.1
COPY scripts/extraction-texte.mjs ./
ENV NODE_ENV=production TESSERACT_PATH=tesseract
USER node
CMD ["node", "extraction-texte.mjs"]
