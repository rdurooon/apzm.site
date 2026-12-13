FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app

COPY requirements.txt ./
COPY deploy/requirements.txt requirements.txt.deploy
RUN pip install --no-cache-dir -r requirements.txt -r requirements.txt.deploy

COPY main.py ./
COPY routes routes
COPY tools tools
COPY templates templates
COPY static static
COPY deploy/start.sh /usr/local/bin/apzm-start
RUN mkdir -p data static/images/cards static/images/titles static/images/covers static/images/news \
    && cp -r static/images/parceiros /opt/apzm-partners

EXPOSE 5000
ENTRYPOINT ["sh", "/usr/local/bin/apzm-start"]
CMD ["gunicorn", "--bind", "0.0.0.0:5000", "--capture-output", "main:app"]
