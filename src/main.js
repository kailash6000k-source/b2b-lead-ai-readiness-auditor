import { Actor } from 'apify';
import { gotScraping } from 'got-scraping';
import * as cheerio from 'cheerio';

await Actor.init();

const input = (await Actor.getInput()) || {};
const rawDomains = input.domains || [];
const checkAiReadiness = input.checkAiReadiness !== false;
const concurrency = Math.min(Math.max(input.concurrency || 5, 1), 20);

if (!rawDomains.length) {
    throw new Error('Please provide at least one domain or URL in "domains".');
}

function normalizeUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return null;
    if (/^https?:\/\//i.test(trimmed)) return trimmed.replace(/\/+$/, '');
    return `https://${trimmed.replace(/^\/+|\/+$/g, '')}`;
}

function extractEmails(text) {
    const matches = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
    const blocked = ['example.com', 'sentry.io', 'wixpress.com', 'w3.org'];
    return [...new Set(
        matches
            .map((e) => e.toLowerCase())
            .filter((e) => !e.endsWith('.png') && !e.endsWith('.jpg') && !blocked.some((b) => e.includes(b)))
    )].slice(0, 10);
}

function detectTech(html) {
    const lower = html.toLowerCase();
    const stack = [];
    if (lower.includes('cdn.shopify.com')) stack.push('Shopify');
    if (lower.includes('wp-content') || lower.includes('wp-includes')) stack.push('WordPress');
    if (lower.includes('__next')) stack.push('Next.js');
    if (lower.includes('webflow')) stack.push('Webflow');
    if (lower.includes('hubspot')) stack.push('HubSpot');
    if (lower.includes('googletagmanager.com') || lower.includes('gtag(')) stack.push('Google Analytics/GTM');
    if (lower.includes('intercom')) stack.push('Intercom');
    if (lower.includes('stripe.com')) stack.push('Stripe');
    if (lower.includes('razorpay.com')) stack.push('Razorpay');
    return stack;
}

async function fetchSafe(url, timeoutMs = 8000) {
    try {
        const res = await gotScraping({
            url,
            timeout: { request: timeoutMs },
            retry: { limit: 1 },
            throwHttpErrors: false,
            followRedirect: true,
        });
        return { ok: res.statusCode >= 200 && res.statusCode < 400, status: res.statusCode, body: res.body || '' };
    } catch {
        return { ok: false, status: 0, body: '' };
    }
}

async function auditDomain(raw) {
    const baseUrl = normalizeUrl(raw);
    if (!baseUrl) return null;

    const home = await fetchSafe(baseUrl);
    if (!home.ok || !home.body) {
        return {
            domain: raw,
            url: baseUrl,
            status: home.status,
            reachable: false,
            error: 'Could not reach homepage',
            auditedAt: new Date().toISOString(),
        };
    }

    const $ = cheerio.load(home.body);
    const title = $('title').first().text().trim();
    const metaDescription = $('meta[name="description"]').attr('content')?.trim() || '';
    const h1 = $('h1').first().text().trim();
    const hasSchemaOrg = home.body.includes('application/ld+json');

    const links = $('a[href]').map((_, el) => $(el).attr('href')).get();
    const socials = {
        linkedin: links.find((l) => l.includes('linkedin.com/')) || null,
        twitter: links.find((l) => l.includes('twitter.com/') || l.includes('x.com/')) || null,
        instagram: links.find((l) => l.includes('instagram.com/')) || null,
        youtube: links.find((l) => l.includes('youtube.com/')) || null,
    };

    const emails = extractEmails(home.body);
    const techStack = detectTech(home.body);

    let aiReadiness = null;
    if (checkAiReadiness) {
        const [robots, llms] = await Promise.all([
            fetchSafe(`${baseUrl}/robots.txt`, 5000),
            fetchSafe(`${baseUrl}/llms.txt`, 5000),
        ]);
        const robotsText = robots.ok ? robots.body.toLowerCase() : '';
        const blocksGptBot = /user-agent:\s*gptbot[\s\S]{0,60}disallow:\s*\//i.test(robotsText);
        const blocksClaudeBot = /user-agent:\s*claudebot[\s\S]{0,60}disallow:\s*\//i.test(robotsText);

        aiReadiness = {
            hasRobotsTxt: robots.ok,
            hasLlmsTxt: llms.ok && llms.body.trim().length > 20,
            blocksGptBot,
            blocksClaudeBot,
            hasJsonLdSchema: hasSchemaOrg,
        };
    }

    const result = {
        domain: raw,
        url: baseUrl,
        status: home.status,
        reachable: true,
        title,
        metaDescription,
        h1,
        emails,
        socials,
        techStack,
        aiReadiness,
        auditedAt: new Date().toISOString(),
    };

    // Pay-Per-Event billing: charge only for successfully audited domains
    await Actor.pushData(result);
    try {
        await Actor.charge({ eventName: 'domain-audited', count: 1 });
    } catch {
        // Ignored during local runs without PPE configured
    }

    return result;
}

const queue = [...rawDomains];
const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length > 0) {
        const domain = queue.shift();
        await auditDomain(domain);
    }
});

await Promise.all(workers);
await Actor.exit();
