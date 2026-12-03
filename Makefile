# Production commands, run on the server from the repository root. They use the images the
# "Publish images" workflow pushed; nothing is built. Development uses compose.yaml (README).
COMPOSE = docker compose -f deploy/compose.yaml

.PHONY: deploy load-data ps logs psql backup set-webhook

# `IMAGE_TAG=<commit sha> make deploy` pins a version, which is also how to roll back.
# Caddy is recreated so that it reads a changed Caddyfile.
deploy:
	git pull --ff-only
	$(COMPOSE) pull api web
	$(COMPOSE) up -d --wait --remove-orphans
	$(COMPOSE) up -d --wait --no-deps --force-recreate caddy
	$(COMPOSE) ps

# Loads or refreshes the dictionaries; the site keeps answering meanwhile.
load-data:
	$(COMPOSE) --profile etl pull etl
	$(COMPOSE) --profile etl run --rm etl

ps:
	$(COMPOSE) ps

logs:
	$(COMPOSE) logs -f --tail 100 api web caddy

psql:
	$(COMPOSE) exec db psql -U krynica

# What a dictionary load cannot rebuild.
backup:
	umask 077; $(COMPOSE) exec -T db pg_dump -U krynica -t ai_cache -t ai_credits -t word_of_day -t hidden_words -t referral_codes -t telegram_grants -t users -t credit_events -t star_payments krynica > backup-$$(date +%F).sql
	gzip -f backup-$$(date +%F).sql

# Registers the Telegram bot webhook with the updates Krynica handles.
set-webhook:
	$(COMPOSE) exec -T api python -c 'import sys, httpx; from app.settings import get_settings; s = get_settings(); assert s.telegram_bot_token and s.telegram_webhook_secret, "TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET must be set"; url = f"{s.site_url}/api/telegram/webhook"; r = httpx.post(f"https://api.telegram.org/bot{s.telegram_bot_token}/setWebhook", json={"url": url, "secret_token": s.telegram_webhook_secret, "allowed_updates": ["message", "pre_checkout_query", "inline_query"]}, timeout=10.0); r.raise_for_status(); body = r.json(); print(url, body); sys.exit(0 if body.get("ok") else 1)'
