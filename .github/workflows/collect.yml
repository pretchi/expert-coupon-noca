name: Collect sports fixtures

on:
  push:
    branches: [main]
    paths:
      - "scripts/collect.mjs"
      - "config/api-keys.json"
      - "scripts/check-api-keys.mjs"
      - "scripts/test-api-sports.mjs"
      - "scripts/collect-tavily-discovery.mjs"
      - "scripts/collect-tennis-fallback.mjs"
      - "scripts/validate-data.mjs"
      - "scripts/archive.mjs"
      - "scripts/compact-matches.mjs"
      - "scripts/update-source-registry.mjs"
      - "scripts/build-knowledge-base.mjs"
      - ".github/workflows/collect.yml"
  schedule:
    - cron: "17 */4 * * *"
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: expert-coupon-data-writers
  cancel-in-progress: false

jobs:
  collect:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout latest main
        uses: actions/checkout@v4
        with:
          ref: main
          fetch-depth: 0
      - name: Set up Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Check registered API secrets (values never exposed)
        env:
          TAVILY_API_KEY: ${{ secrets.TAVILY_API_KEY }}
          TAVILY_FREE_QUOTA_CONFIRMED: ${{ vars.TAVILY_FREE_QUOTA_CONFIRMED }}
          LIVE_TENNIS_API_KEY: ${{ secrets.LIVE_TENNIS_API_KEY }}
          LIVE_TENNIS_FREE_QUOTA_CONFIRMED: ${{ vars.LIVE_TENNIS_FREE_QUOTA_CONFIRMED }}
          API_FOOTBALL_KEY: ${{ secrets.API_FOOTBALL_KEY }}
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
          XAI_API_KEY: ${{ secrets.XAI_API_KEY }}
          GROQ_API_KEY: ${{ secrets.GROQ_API_KEY }}
        run: node scripts/check-api-keys.mjs
      - name: Test API-Sports key (one request, no retry)
        continue-on-error: true
        env:
          API_FOOTBALL_KEY: ${{ secrets.API_FOOTBALL_KEY }}
        run: node scripts/test-api-sports.mjs
      - name: Collect public fixtures
        run: node scripts/collect.mjs
      - name: Discover distant fixture calendars with Tavily (optional, quota-limited)
        continue-on-error: true
        env:
          TAVILY_API_KEY: ${{ secrets.TAVILY_API_KEY }}
          TAVILY_FREE_QUOTA_CONFIRMED: "true"
        run: node scripts/collect-tavily-discovery.mjs
      - name: Collect tennis fixtures from independent free fallback
        env:
          LIVE_TENNIS_API_KEY: ${{ secrets.LIVE_TENNIS_API_KEY }}
        run: node scripts/collect-tennis-fallback.mjs
      - name: Validate merged sports data
        run: node scripts/validate-data.mjs
      - name: Archive finished fixtures and expire stale live labels
        run: node scripts/archive.mjs
      - name: Build the reusable sports knowledge base
        run: node scripts/build-knowledge-base.mjs
      - name: Update the central source catalogue
        run: node scripts/update-source-registry.mjs
      - name: Organize matches by Algerian local day and kickoff time
        run: node scripts/calendar-organizer.mjs
      - name: Validate organized calendar
        run: node -e "const c=require('./data/calendar.json'); if(!Array.isArray(c.days)||c.scheduled_matches+c.unscheduled_count!==c.total_matches) process.exit(1); console.log(c.scheduled_matches,'fixtures organized across',c.days.length,'days')"
      - name: Compact active fixture data for faster downloads
        run: node scripts/compact-matches.mjs
      - name: Commit updated calendar safely
        shell: bash
        run: |
          set -euo pipefail
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add -f data/matches.json data/calendar.json data/source-registry.json data/match-knowledge.json data/source-observations.json data/tennis-source-status.json data/tavily-discovery-status.json data/archive/
          if git diff --cached --quiet; then
            echo "Calendar unchanged."
            exit 0
          fi
          git commit -m "Weekly update sports fixtures"
          for attempt in 1 2 3; do
            git fetch origin main
            if ! git rebase origin/main; then
              conflicts="$(git diff --name-only --diff-filter=U)"
              if [ -z "$conflicts" ]; then
                git rebase --abort
                exit 1
              fi
              while IFS= read -r file; do
                case "$file" in
                  data/matches.json|data/calendar.json|data/source-registry.json|data/match-knowledge.json|data/source-observations.json|data/tennis-source-status.json|data/tavily-discovery-status.json)
                    git checkout --theirs -- "$file"
                    git add "$file"
                    ;;
                  *)
                    echo "Unexpected rebase conflict: $file"
                    git rebase --abort
                    exit 1
                    ;;
                esac
              done <<< "$conflicts"
              GIT_EDITOR=true git rebase --continue
            fi
            if git push origin HEAD:main; then
              echo "Weekly calendar committed and pushed."
              exit 0
            fi
            echo "Push race on attempt $attempt; retrying."
          done
          echo "Could not push calendar after 3 attempts."
          exit 1
