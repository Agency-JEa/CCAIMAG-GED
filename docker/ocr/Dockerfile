# Tesseract OCR (français + anglais) pour le worker d'extraction en local.
# Homebrew ne fournit plus Tesseract prêt à l'emploi sur les Mac Intel :
# on le fait tourner dans Docker, comme le reste du projet.
FROM ubuntu:24.04
RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-fra tesseract-ocr-eng \
 && rm -rf /var/lib/apt/lists/*
ENTRYPOINT ["tesseract"]
