# B2B Lead, Tech-Stack & AI-Readiness Auditor

Fast, lightweight HTTP auditor that enriches any list of company domains with:
- **Contacts & Socials:** Public emails, LinkedIn, X/Twitter, Instagram, and YouTube links
- **Tech Stack Signals:** Detects Shopify, WordPress, Next.js, Webflow, HubSpot, GTM/GA, Intercom, Stripe, and Razorpay
- **AI Search Readiness:** Checks `/robots.txt` (whether `GPTBot` / `ClaudeBot` are blocked), `/llms.txt` presence, and JSON-LD schema markup
- **SEO Basics:** Page title, meta description, and H1 tag

## Why use this Actor?
- **No headless browser:** Pure HTTP speed with minimal compute cost.
- **Pay-Per-Event:** Only pay for domains that are successfully audited.
- **Agency & Outreach Ready:** Export clean JSON/CSV directly into Make, n8n, Zapier, or your CRM.

## Example Input
```json
{
  "domains": ["stripe.com", "shopify.com"],
  "checkAiReadiness": true,
  "concurrency": 5
}
