# Production commands, run on the server from the repository root. They use the images the
# "Publish images" workflow pushed; nothing is built. Development uses compose.yaml (README).
COMPOSE = docker compose -f deploy/compose.yaml

.PHONY: deploy load-data ps logs psql backup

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
