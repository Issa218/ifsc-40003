/* globals Chart:false, d3:false, topojson:false */

(() => {
  'use strict'

// Configurations
  const REFRESH_MS = 5 * 60 * 1000 // re-read data/feeds.json (cheap, local file)
  const PROXY_REFRESH_MS = 15 * 60 * 1000 // only user-added feeds still go through proxies
  const SNAPSHOT_URLS = ['data/feeds.json', '../data/feeds.json', '/data/feeds.json', '../cyber-dash/data/feeds.json'] // written by fetch_feeds.py / serve.py
  const WORLD_URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json'
  const TAGS = ['Data Breach', 'Ransomware', 'Industry Attack', 'Government Attack']
  const TAG_COLORS = { 'Data Breach': '#fd7e14', Ransomware: '#dc3545', 'Industry Attack': '#3b6fd8', 'Government Attack': '#1aa6a6' }
  const BAR_COLORS = ['#dc3545', '#fd7e14', '#f2b01e', '#1aa6a6', '#3b6fd8', '#8e44ad']

  // Browser can't read most RSS feeds directly (CORS), so requests go through public proxies, tried in order.
  // For production, replace these with your own tiny proxy / serverless function.
  const PROXIES = [
    u => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
    u => `https://corsproxy.io/?url=${encodeURIComponent(u)}`,
    u => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`
  ]

  // Feed URLs are best guesses at each site's RSS/Atom endpoint. Fix or disable any of them in Tools.
  const DEFAULT_FEEDS = [
    ['AhnLab ASEC', 'https://asec.ahnlab.com/en/feed/'],
    ['Unit 42', 'https://unit42.paloaltonetworks.com/feed/'],
    ['Microsoft Security', 'https://www.microsoft.com/en-us/security/blog/feed/'],
    ['Industrial Cyber', 'https://industrialcyber.co/feed/'],
    ['Cyber Security News', 'https://cybersecuritynews.com/feed/'],
    ['The DFIR Report', 'https://thedfirreport.com/feed/'],
    ['SOCRadar', 'https://socradar.io/feed/'],
    ['Dark Reading', 'https://www.darkreading.com/rss.xml'],
    ['Red Packet Security', 'https://www.redpacketsecurity.com/feed/'],
    ['GovTech Security', 'https://www.govtech.com/security/rss'],
    ['ReliaQuest', 'https://reliaquest.com/feed/'],
    ['ThreatBeaconX', 'https://www.threatbeaconx.com/feed/'],
    ['The Register', 'https://www.theregister.com/security/headlines.atom'],
    ['SecurityWeek', 'https://www.securityweek.com/feed/'],
    ['The Hacker News', 'https://feeds.feedburner.com/TheHackersNews'],
    ['Securelist', 'https://securelist.com/feed/'],
    ['BleepingComputer', 'https://www.bleepingcomputer.com/feed/'],
    ['SANS ISC', 'https://isc.sans.edu/rssfeed.xml'],
    ['Security Magazine', 'https://www.securitymagazine.com/rss'],
    ['CyberScoop', 'https://cyberscoop.com/feed/'],
    ['GBHackers', 'https://gbhackers.com/feed/'],
    ['Google News: ransomware', 'https://news.google.com/rss/search?q=ransomware&hl=en-US&gl=US&ceid=US:en']
  ].map(([name, url]) => ({ name, url, enabled: true, builtin: true }))


  //  Sorting(countries, actors, industries, patterns)

  // n = display name, m = name used by the world-atlas map, ci = case-insensitive aliases, cs = case-sensitive aliases
  const C = (n, ci = [], cs = [], m = n) => ({ n, m, ci: [n, ...ci], cs })
  const COUNTRIES = [
    C('United States', ['United States of America', 'U.S.', 'USA', 'American', 'Americans', 'Pentagon', 'Texas', 'California', 'Florida', 'New York', 'Ohio', 'Michigan', 'Illinois', 'Pennsylvania', 'Virginia', 'Colorado', 'Oregon', 'Arizona', 'Minnesota', 'Wisconsin', 'Maryland', 'Massachusetts', 'North Carolina', 'Tennessee', 'Kentucky', 'Louisiana', 'Nevada', 'Oklahoma', 'Kansas', 'Missouri', 'New Jersey', 'Utah', 'Alabama', 'Arkansas'], ['US'], 'United States of America'),
    C('Canada', ['Canadian', 'Ontario', 'Quebec', 'Toronto']),
    C('Mexico', ['Mexican']),
    C('Brazil', ['Brazilian']),
    C('Argentina', ['Argentinian', 'Argentine']),
    C('Chile', ['Chilean']),
    C('Colombia', ['Colombian']),
    C('Peru', ['Peruvian']),
    C('United Kingdom', ['Britain', 'British', 'England', 'Scotland', 'Wales', 'London'], ['UK', 'U.K.']),
    C('France', ['French', 'Paris']),
    C('Germany', ['German', 'Berlin']),
    C('Italy', ['Italian']),
    C('Spain', ['Spanish']),
    C('Portugal', ['Portuguese']),
    C('Netherlands', ['Dutch']),
    C('Belgium', ['Belgian']),
    C('Switzerland', ['Swiss']),
    C('Austria', ['Austrian']),
    C('Poland', ['Polish']),
    C('Czechia', ['Czech', 'Czech Republic']),
    C('Ukraine', ['Ukrainian']),
    C('Russia', ['Russian', 'Russian-speaking', 'Kremlin']),
    C('Belarus', ['Belarusian']),
    C('Turkey', ['Turkish', 'Türkiye']),
    C('Sweden', ['Swedish']),
    C('Norway', ['Norwegian']),
    C('Denmark', ['Danish']),
    C('Finland', ['Finnish']),
    C('Ireland', ['Irish']),
    C('Greece', ['Greek']),
    C('Romania', ['Romanian']),
    C('Hungary', ['Hungarian']),
    C('Israel', ['Israeli']),
    C('Iran', ['Iranian', 'Tehran']),
    C('Iraq', ['Iraqi']),
    C('Saudi Arabia', ['Saudi']),
    C('United Arab Emirates', ['Emirati', 'Dubai', 'Abu Dhabi'], ['UAE']),
    C('Egypt', ['Egyptian']),
    C('South Africa', ['South African']),
    C('Nigeria', ['Nigerian']),
    C('Kenya', ['Kenyan']),
    C('India', ['Indian']),
    C('Pakistan', ['Pakistani']),
    C('Bangladesh', ['Bangladeshi']),
    C('China', ['Chinese', 'Beijing', 'PRC']),
    C('Taiwan', ['Taiwanese']),
    C('Japan', ['Japanese']),
    C('South Korea', ['South Korean', 'Seoul']),
    C('North Korea', ['North Korean', 'DPRK', 'Pyongyang']),
    C('Vietnam', ['Vietnamese']),
    C('Thailand', ['Thai']),
    C('Indonesia', ['Indonesian']),
    C('Malaysia', ['Malaysian']),
    C('Singapore', ['Singaporean']),
    C('Philippines', ['Philippine', 'Filipino']),
    C('Australia', ['Australian']),
    C('New Zealand', ['Kiwi']),
    C('Kazakhstan', ['Kazakh']),
    C('Lebanon', ['Lebanese']),
    C('Syria', ['Syrian']),
    C('Morocco', ['Moroccan']),
    C('Algeria', ['Algerian']),
    C('Libya', ['Libyan'])
  ]
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  COUNTRIES.forEach(c => {
    c.reCI = new RegExp(`(?<![A-Za-z])(?:${c.ci.map(escRe).join('|')})(?![A-Za-z])`, 'gi')
    c.reCS = c.cs.length ? new RegExp(`(?<![A-Za-z])(?:${c.cs.map(escRe).join('|')})(?![A-Za-z])`, 'g') : null
  })
  const COUNTRY_BY_MAP = Object.fromEntries(COUNTRIES.map(c => [c.m, c.n]))
  const STATE_ACTOR_COUNTRIES = new Set(['Russia', 'China', 'North Korea', 'Iran'])

  const ATK_AFTER = /^[\s-]*(linked|nexus|backed|based|state|sponsored|speaking|government hackers|hackers?|threat|APT|actors?|groups?|cyber ?(criminals?|espionage|actors?)|operatives|affiliated|intelligence|military|nation)/i
  const ATK_BEFORE = /\b(attributed to|linked to|backed by|sponsored by|state-sponsored|hackers from|actors? from|groups? from|attackers? from|operators? from)\s+(the\s+)?$/i
  const VIC_BEFORE = /\b(in|against|targeting|targets?|across|within|inside|of|into|hit)\s+(the\s+)?$/i

  const C2 = (name, re, origin = null, ransom = false) => ({ name, re, origin, ransom })
  const ACTORS = [
    // Ransomware / extortion groups
    C2('LockBit', /\bLockBit\b/i, 'Russia', true), C2('Akira', /\bAkira\b/i, null, true), C2('Qilin', /\bQilin\b/i, null, true),
    C2('Cl0p', /\bCl0p\b|\bClop\b/i, 'Russia', true), C2('BlackCat/ALPHV', /\bBlackCat\b|\bALPHV\b/i, null, true),
    C2('RansomHub', /\bRansomHub\b/i, null, true), C2('Black Basta', /\bBlack Basta\b/i, 'Russia', true),
    C2('Medusa', /\bMedusa (ransomware|group|gang)\b/i, null, true), C2('INC Ransom', /\bINC Ransom\b/i, null, true),
    C2('Lynx', /\bLynx (ransomware|group)\b/i, null, true), C2('Interlock', /\bInterlock (ransomware|group)\b/i, null, true),
    C2('Hunters International', /\bHunters International\b/i, null, true), C2('DragonForce', /\bDragonForce\b/i, null, true),
    C2('Everest', /\bEverest (ransomware|group|gang)\b/i, 'Russia', true), C2('Rhysida', /\bRhysida\b/i, null, true),
    C2('BianLian', /\bBianLian\b/i, null, true), C2('8Base', /\b8Base\b/i, null, true),
    C2('Play', /\bPlay (ransomware|group|gang)\b/i, null, true), C2('Cactus', /\bCactus (ransomware|group)\b/i, null, true),
    C2('SafePay', /\bSafePay\b/i, null, true), C2('Conti', /\bConti\b/, 'Russia', true), C2('REvil', /\bREvil\b/i, 'Russia', true),
    C2('Babuk', /\bBabuk\b/i, null, true), C2('Sarcoma', /\bSarcoma (ransomware|group)\b/i, null, true),
    C2('Warlock', /\bWarlock (ransomware|group)\b/i, null, true), C2('Fog', /\bFog ransomware\b/i, null, true),
    C2('Chaos', /\bChaos ransomware\b/i, null, true), C2('Embargo', /\bEmbargo (ransomware|group)\b/i, null, true),
    C2('Scattered Spider', /\bScattered Spider\b/i, null, true), C2('ShinyHunters', /\bShinyHunters\b/i, null, false),
    // State-linked
    C2('APT28', /\bAPT ?28\b|\bFancy Bear\b|\bForest Blizzard\b|\bStrontium\b/i, 'Russia'),
    C2('APT29', /\bAPT ?29\b|\bCozy Bear\b|\bMidnight Blizzard\b|\bNobelium\b/i, 'Russia'),
    C2('Sandworm', /\bSandworm\b|\bSeashell Blizzard\b/i, 'Russia'), C2('Turla', /\bTurla\b/i, 'Russia'),
    C2('Gamaredon', /\bGamaredon\b/i, 'Russia'),
    C2('APT41', /\bAPT ?41\b/i, 'China'), C2('Volt Typhoon', /\bVolt Typhoon\b/i, 'China'), C2('Salt Typhoon', /\bSalt Typhoon\b/i, 'China'),
    C2('Mustang Panda', /\bMustang Panda\b/i, 'China'), C2('APT10', /\bAPT ?10\b/i, 'China'),
    C2('Lazarus', /\bLazarus\b/i, 'North Korea'), C2('Kimsuky', /\bKimsuky\b/i, 'North Korea'),
    C2('Andariel', /\bAndariel\b/i, 'North Korea'), C2('APT37', /\bAPT ?37\b/i, 'North Korea'),
    C2('MuddyWater', /\bMuddyWater\b/i, 'Iran'), C2('APT34/OilRig', /\bAPT ?34\b|\bOilRig\b/i, 'Iran'),
    C2('Charming Kitten', /\bCharming Kitten\b|\bAPT ?35\b/i, 'Iran'), C2('CyberAv3ngers', /\bCyberAv3ngers\b/i, 'Iran')
  ]
  const MS_ORIGIN = { Typhoon: 'China', Blizzard: 'Russia', Sandstorm: 'Iran', Sleet: 'North Korea' }
  const GENERIC_ACTORS = [
    { re: /\bAPT ?-?\d{1,2}\b/gi, fmt: m => m.toUpperCase().replace(/[ -]/g, '') },
    { re: /\b(?:Storm|DEV|UNC|UAT|TA|FIN|CL-[A-Z]+)-?\d{3,4}\b/g, fmt: m => m },
    { re: /\b[A-Z][a-z]+ (Typhoon|Blizzard|Sandstorm|Sleet|Tempest)\b/g, fmt: m => m }
  ]

  const INDUSTRIES = {
    Healthcare: /\b(hospital|health ?care|medical|clinic|patients?|pharma\w*|health system)\b/i,
    'Financial Services': /\b(bank|banking|financial|insurance|insurer|fintech|credit union|payments?|crypto\w*|brokerage)\b/i,
    Government: /\b(government|federal|ministry|municipal\w*|city of|county|state agency|public sector|council|department of|parliament|embassy|police|sheriff|town of)\b/i,
    Education: /\b(school|schools|universit\w+|college|education|students?|K-12)\b/i,
    'Energy & Utilities': /\b(energy|oil|natural gas|power grid|utility|utilities|electric\w*|water (system|utility)|pipeline)\b/i,
    Manufacturing: /\b(manufactur\w+|industrial|factory|automotive|steel)\b/i,
    'Retail & Hospitality': /\b(retail\w*|e-?commerce|restaurant|hospitality|hotel|casino|supermarket)\b/i,
    Technology: /\b(software|SaaS|cloud provider|IT services|tech company|semiconductor|managed service provider|MSP)\b/i,
    Telecommunications: /\b(telecom\w*|mobile operator|ISP|wireless carrier)\b/i,
    'Transportation & Logistics': /\b(airline|airport|aviation|shipping|logistics|seaport|railway|transit|trucking)\b/i,
    'Defense & Aerospace': /\b(defen[sc]e|military|army|navy|aerospace|air force)\b/i,
    'Critical Infrastructure / OT': /\b(ICS|SCADA|operational technology|critical infrastructure|PLC)\b/,
    'Legal & Professional': /\b(law firm|legal services|consultancy|accounting firm)\b/i,
    Media: /\b(newspaper|broadcaster|media company|publisher)\b/i
  }

  const RANSOM_RE = /\bransom(ware|ed)?\b|\bdouble extortion\b|\bleak site\b|\bencrypt(ed|ion) (files|systems|network)/i
  const BREACH_RE = /\b(data breach|breach(ed)?|data leak(ed)?|leaked|exposed (data|records)|stolen data|exfiltrat\w+|data theft|stole|stolen|compromised (data|accounts|records))\b/i
  const HIT_RE = /\b(attack(ed|s)? on|hit by|targets?|targeted|targeting|hacked|compromis\w+|victims?|disrupt\w+|outage|cyber ?attack|breach\w*|incident|ransom\w*|intrusion)\b/i
  const ATTACK_RE = /\b(attack\w*|breach\w*|ransom\w*|hack\w*|leak\w*|stolen|compromis\w+|exploit\w*|malware|incident|campaign|exfiltrat\w+|intrusion|APT|threat actor|extortion)\b/i

  const DATA_TYPES = [
    ['Credentials', /\b(credentials?|passwords?|login details|account takeover)\b/i],
    ['Personal data (PII)', /\b(personal (data|information)|PII|date of birth|identity (data|theft)|names and addresses)\b/i],
    ['SSNs / IDs', /\b(social security|SSNs?|passports?|national ID|driver'?s licen[sc]e)\b/i],
    ['Financial data', /\b(bank account|credit card|payment (card|data)|financial (data|records|information)|IBAN)\b/i],
    ['Health records', /\b(medical records?|patient (data|records|information)|health (data|records|information)|PHI|HIPAA)\b/i],
    ['Source code / IP', /\b(source code|intellectual property|trade secrets?|proprietary (data|code))\b/i],
    ['Customer data', /\b(customer (data|records|information|database))\b/i],
    ['Employee data', /\b(employee (data|records|information)|HR (data|records))\b/i],
    ['Emails / documents', /\b(emails?|internal documents|confidential documents|files stolen)\b/i]
  ]
  const CVE_RE = /CVE-\d{4}-\d{4,7}/gi
  const TREND_TERMS = ['zero-day', 'phishing', 'infostealer', 'botnet', 'DDoS', 'supply chain', 'wiper', 'backdoor', 'Cobalt Strike', 'Mimikatz', 'extortion', 'deepfake', 'AI', 'MFA bypass', 'ClickFix']


  const $ = (s, r = document) => r.querySelector(s)
  const $$ = (s, r = document) => [...r.querySelectorAll(s)]
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const store = {
    get (k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch { return d } },
    set (k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* quota */ } },
    del (k) { try { localStorage.removeItem(k) } catch { /* ignore */ } }
  }
  const countBy = (arr) => { const m = new Map(); arr.forEach(k => m.set(k, (m.get(k) || 0) + 1)); return m }
  const top = (m, n = 10) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n)
  const fmtNum = n => {
    if (!n) return '0'
    const u = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]
    for (const [v, s] of u) if (n >= v) return (n / v).toFixed(n / v >= 100 ? 0 : 1).replace(/\.0$/, '') + s
    return String(Math.round(n))
  }
  const fmtGB = gb => gb >= 1024 ? (gb / 1024).toFixed(1).replace(/\.0$/, '') + ' TB' : gb >= 1 ? Math.round(gb) + ' GB' : Math.round(gb * 1024) + ' MB'
  const fmtDate = ts => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const ago = ts => {
    const h = (Date.now() - ts) / 36e5
    return h < 1 ? Math.max(1, Math.round(h * 60)) + 'm ago' : h < 48 ? Math.round(h) + 'h ago' : Math.round(h / 24) + 'd ago'
  }
  const tagClass = t => 'tag tag-' + t.replace(/ /g, '-')
  // The header search box and status text are optional: pages without them must still work.
  const setStatus = t => { const el = $('#statusText'); if (el) el.textContent = t }
  const setSearch = v => { const el = $('#searchBox'); if (el) el.value = v }
  const stripHtml = h => { const d = document.createElement('div'); d.innerHTML = h || ''; return (d.textContent || '').replace(/\s+/g, ' ').trim() }

// Fetching feeds and parsing

  // Proxies are tried in parallel (first good answer wins) instead of one after another,
  // so a dead proxy no longer adds 15 s per feed.
  async function fetchFeedText (url, ms = 8000) {
    return Promise.any(PROXIES.map(async proxy => {
      const ctl = new AbortController()
      const t = setTimeout(() => ctl.abort(), ms)
      try {
        const r = await fetch(proxy(url), { signal: ctl.signal })
        if (!r.ok) throw new Error('HTTP ' + r.status)
        const txt = await r.text()
        if (!/<(rss|feed|rdf)/i.test(txt)) throw new Error('Not an RSS/Atom feed')
        return txt
      } finally { clearTimeout(t) }
    })).catch(e => { throw new Error((e.errors && e.errors[0] && e.errors[0].message) || 'All proxies failed') })
  }

  // One request for everything the server already collected.
  async function loadSnapshot () {
    for (const url of SNAPSHOT_URLS) {
      try {
        const r = await fetch(url + '?t=' + Date.now(), { cache: 'no-store' })
        if (!r.ok) continue
        const j = await r.json()
        if (!j || !Array.isArray(j.items)) continue
        ;(j.feeds || []).forEach(f => {
          state.status[f.url] = f.ok ? { ok: true, count: f.count } : { ok: false, err: f.error || 'Failed' }
        })
        return j
      } catch { /* try the next location */ }
    }
    return null
  }

  function parseFeed (xml, feed) {
    const doc = new DOMParser().parseFromString(xml, 'text/xml')
    if (doc.querySelector('parsererror')) throw new Error('XML parse error')
    const nodes = [...doc.getElementsByTagName('item'), ...doc.getElementsByTagName('entry')]
    const txt = (n, ...names) => {
      for (const nm of names) { const e = n.getElementsByTagName(nm)[0]; if (e && e.textContent.trim()) return e.textContent.trim() }
      return ''
    }
    return nodes.map(n => {
      let link = txt(n, 'link')
      const atomLink = n.getElementsByTagName('link')[0]
      if (atomLink && atomLink.getAttribute('href')) link = atomLink.getAttribute('href')
      const dateStr = txt(n, 'pubDate', 'published', 'updated', 'dc:date')
      const ts = Date.parse(dateStr) || Date.now()
      return {
        title: stripHtml(txt(n, 'title')),
        link,
        desc: stripHtml(txt(n, 'description', 'summary', 'content:encoded', 'content')).slice(0, 700),
        ts,
        source: feed.name
      }
    }).filter(i => i.title && i.link)
  }

//  Analytics

  function findActors (text) {
    const found = new Map()
    for (const a of ACTORS) if (a.re.test(text)) found.set(a.name, { name: a.name, origin: a.origin, ransom: a.ransom })
    for (const g of GENERIC_ACTORS) {
      for (const m of text.matchAll(g.re)) {
        const name = g.fmt(m[0])
        if (found.has(name) || [...found.keys()].some(k => k.includes(name))) continue
        const ms = /(Typhoon|Blizzard|Sandstorm|Sleet)$/.exec(name)
        found.set(name, { name, origin: ms ? MS_ORIGIN[ms[1]] : null, ransom: false })
      }
    }
    return [...found.values()]
  }

  function findCountries (text, actors) {
    const victims = new Set()
    const attackers = new Set()
    const attackish = ATTACK_RE.test(text)
    for (const c of COUNTRIES) {
      const hits = []
      for (const re of [c.reCI, c.reCS]) {
        if (!re) continue
        re.lastIndex = 0
        for (const m of text.matchAll(re)) hits.push({ i: m.index, len: m[0].length })
      }
      for (const h of hits) {
        const before = text.slice(Math.max(0, h.i - 32), h.i)
        const after = text.slice(h.i + h.len, h.i + h.len + 40)
        const isAtk = ATK_AFTER.test(after) || ATK_BEFORE.test(before) ||
          (STATE_ACTOR_COUNTRIES.has(c.n) && attackish && !VIC_BEFORE.test(before))
        ;(isAtk ? attackers : victims).add(c.n)
      }
    }
    actors.forEach(a => a.origin && attackers.add(a.origin))
    return { victims: [...victims], attackers: [...attackers] }
  }

  function extractData (text) {
    let records = 0
    const rr = /(\d[\d,.]*)\s?(billion|million|thousand|bn|m|k|b)?\s+(?:[A-Za-z-]+\s){0,2}?(records|customers|users|individuals|people|accounts|patients|files|emails|passwords|credentials|employees|clients|members|rows)\b/gi
    for (const m of text.matchAll(rr)) {
      let n = parseFloat(m[1].replace(/,/g, ''))
      if (!isFinite(n)) continue
      const u = (m[2] || '').toLowerCase()
      n *= u === 'billion' || u === 'bn' || u === 'b' ? 1e9 : u === 'million' || u === 'm' ? 1e6 : u === 'thousand' || u === 'k' ? 1e3 : 1
      if (n >= 100 && n < 1e11) records = Math.max(records, n)
    }
    let gb = 0
    for (const m of text.matchAll(/(\d[\d,.]*)\s?(PB|TB|GB|MB)\b/gi)) {
      const n = parseFloat(m[1].replace(/,/g, ''))
      const mult = { PB: 1048576, TB: 1024, GB: 1, MB: 1 / 1024 }[m[2].toUpperCase()]
      if (isFinite(n)) gb = Math.max(gb, n * mult)
    }
    const types = DATA_TYPES.filter(([, re]) => re.test(text)).map(([n]) => n)
    return { records, gb, types }
  }

  function analyze (it) {
    const text = `${it.title}. ${it.desc}`
    const actors = findActors(text)
    const { victims, attackers } = findCountries(text, actors)
    const industries = Object.entries(INDUSTRIES).filter(([, re]) => re.test(text)).map(([n]) => n)
    const ransom = RANSOM_RE.test(text) || actors.some(a => a.ransom)
    const breach = BREACH_RE.test(text)
    const hit = HIT_RE.test(text)
    const gov = industries.includes('Government')
    const nonGov = industries.filter(i => i !== 'Government')
    const tags = []
    if (ransom) tags.push('Ransomware')
    if (breach) tags.push('Data Breach')
    if (gov && (hit || breach || ransom)) tags.push('Government Attack')
    if (nonGov.length && (hit || breach || ransom)) tags.push('Industry Attack')
    const data = extractData(text)
    const cves = [...new Set((text.match(CVE_RE) || []).map(s => s.toUpperCase()))]
    return {
      ...it, text, actors, victims, attackers, industries, tags, data, cves,
      isAttack: tags.length > 0 && ATTACK_RE.test(text)
    }
  }

// State and Filtering
  const state = {
    raw: [], feeds: [], status: {}, loading: false, updated: null,
    range: 30, type: 'all', industry: 'all', us: true, q: '', sort: 'date',
    country: null, actor: null, ind: null,
    rankTab: 'countries', rankRole: 'victims', mapMode: 'both', limit: 25,
    view: 'dashboard', trendSource: 'all', trendSort: 'trend'
  }

  function inRange () {
    const cut = Date.now() - state.range * 864e5
    return state.raw.filter(a => a.ts >= cut)
  }

  function attacks () {
    const q = state.q.trim().toLowerCase()
    const list = inRange().filter(a =>
      a.isAttack &&
      (state.type === 'all' || a.tags.includes(state.type)) &&
      (state.industry === 'all' || a.industries.includes(state.industry)) &&
      (!state.us || a.victims.includes('United States') || !a.victims.length) &&
      (!state.country || a.victims.includes(state.country) || a.attackers.includes(state.country)) &&
      (!state.actor || a.actors.some(x => x.name === state.actor)) &&
      (!state.ind || a.industries.includes(state.ind)) &&
      (!q || a.text.toLowerCase().includes(q) || a.source.toLowerCase().includes(q))
    )
    const s = state.sort
    list.sort((x, y) =>
      s === 'records' ? (y.data.records + y.data.gb * 1e3) - (x.data.records + x.data.gb * 1e3) :
      s === 'source' ? x.source.localeCompare(y.source) || y.ts - x.ts :
      s === 'country' ? (x.victims[0] || '~').localeCompare(y.victims[0] || '~') || y.ts - x.ts :
      y.ts - x.ts)
    return list
  }

// Loading and saving feeds is separate from the main state so that the feed list can be edited without affecting the current view.
  function loadFeedList () {
    const saved = store.get('cyd.feeds', [])
    const byUrl = new Map(saved.map(f => [f.url, f]))
    DEFAULT_FEEDS.forEach(d => { if (!byUrl.has(d.url)) byUrl.set(d.url, { ...d }) })
    state.feeds = [...byUrl.values()]
  }
  const saveFeeds = () => store.set('cyd.feeds', state.feeds)

  function setRaw (items) {
    const seen = new Set()
    state.raw = items.filter(i => { if (seen.has(i.link)) return false; seen.add(i.link); return true }).map(analyze)
  }

  let lastProxyRun = 0
  async function refresh () {
    if (state.loading) return
    state.loading = true
    const snap = await loadSnapshot()
    const all = []
    // Built-in feeds are read only from the collected data/feeds.json (browsers can't fetch them directly: CORS).
    // Only feeds added by hand in Tools & Feeds still go through the proxies.
    let feeds = state.feeds.filter(f => f.enabled && !f.builtin)
    if (!snap) {
      state.feeds.filter(f => f.builtin && f.enabled).forEach(f => {
        state.status[f.url] = { ok: false, err: 'data/feeds.json not found. Run the "Update feeds" GitHub Action (or python3 fetch_feeds.py), then reload.' }
      })
    }
    if (snap && snap.items.length) {
      const off = new Set(state.feeds.filter(f => !f.enabled).map(f => f.name))
      all.push(...snap.items.filter(i => !off.has(i.source)))
      state.updated = Date.parse(snap.updated) || Date.now()
      setRaw(all); renderAll()
      if (Date.now() - lastProxyRun < PROXY_REFRESH_MS) feeds = []
    }
    if (feeds.length) lastProxyRun = Date.now()
    let done = 0
    const queue = [...feeds]
    const worker = async () => {
      while (queue.length) {
        const f = queue.shift()
        const t0 = performance.now()
        try {
          const items = parseFeed(await fetchFeedText(f.url), f)
          all.push(...items)
          state.status[f.url] = { ok: true, count: items.length, ms: Math.round(performance.now() - t0) }
        } catch (e) {
          state.status[f.url] = { ok: false, err: e.message }
        }
        done++
        setStatus(`Loading feeds ${done}/${feeds.length}…`)
        if (done % 4 === 0) { setRaw(all); renderAll() } // show results as they arrive
      }
    }
    await Promise.all(Array.from({ length: 6 }, worker))
    if (all.length) {
      setRaw(all)
      store.set('cyd.items', { ts: Date.now(), items: all.slice(0, 600).map(({ title, link, desc, ts, source }) => ({ title, link, desc, ts, source })) })
    }
    if (!snap && all.length) state.updated = Date.now()
    state.loading = false
    renderAll()
  }

// Rendering 
  const hasFilters = () => state.country || state.actor || state.ind

  function renderFilterBar () {
    const inds = Object.keys(INDUSTRIES)
    $('#industrySel').innerHTML = '<option value="all">All industries</option>' +
      inds.map(i => `<option ${state.industry === i ? 'selected' : ''}>${esc(i)}</option>`).join('')
    $$('#typeGroup button').forEach(b => b.classList.toggle('active', b.dataset.type === state.type))
    const chips = []
    if (state.country) chips.push(['country', 'Country: ' + state.country])
    if (state.actor) chips.push(['actor', 'Actor: ' + state.actor])
    if (state.ind) chips.push(['ind', 'Industry: ' + state.ind])
    if (state.q) chips.push(['q', 'Search: ' + state.q])
    $('#activeFilters').innerHTML = chips.map(([k, l]) => `<span class="chip removable" data-clear="${k}">${esc(l)} ✕</span>`).join('')
  }

  function dataLabel (a) {
    const parts = []
    if (a.data.records) parts.push(`<strong>${fmtNum(a.data.records)}</strong> records`)
    if (a.data.gb) parts.push(`<strong>${fmtGB(a.data.gb)}</strong>`)
    const types = a.data.types.slice(0, 3).map(t => `<span class="chip">${esc(t)}</span>`).join('')
    if (!parts.length && !types) return '<span class="text-body-secondary">Not disclosed</span>'
    return parts.join(' · ') + (parts.length && types ? '<br>' : '') + types
  }

  function rowHtml (a) {
    return `<tr>
      <td class="text-nowrap">${fmtDate(a.ts)}<div class="text-body-secondary">${ago(a.ts)}</div></td>
      <td style="min-width:260px"><a href="${esc(a.link)}" target="_blank" rel="noopener noreferrer">${esc(a.title)}</a><div class="text-body-secondary">${esc(a.source)}</div></td>
      <td>${a.tags.map(t => `<span class="${tagClass(t)}">${esc(t)}</span>`).join('')}</td>
      <td>${a.victims.length ? a.victims.slice(0, 3).map(esc).join(', ') : '<span class="text-body-secondary">—</span>'}</td>
      <td>${a.actors.length ? a.actors.slice(0, 2).map(x => esc(x.name)).join(', ') : ''}${a.attackers.length ? `<div class="text-body-secondary">${a.attackers.slice(0, 2).map(esc).join(', ')}</div>` : (a.actors.length ? '' : '<span class="text-body-secondary">—</span>')}</td>
      <td>${a.industries.slice(0, 2).map(esc).join(', ') || '<span class="text-body-secondary">—</span>'}</td>
      <td>${dataLabel(a)}</td></tr>`
  }
  const tableRows = (list, n) => list.length
    ? list.slice(0, n).map(rowHtml).join('')
    : `<tr><td colspan="7" class="text-center text-body-secondary py-4">${state.raw.length
      ? 'No matching attacks. Try widening the time range or switching to Global scope.'
      : 'No feed data yet. <code>data/feeds.json</code> has not been created: run the “Update feeds” GitHub Action (or <code>python3 fetch_feeds.py</code>), then reload. Tools &amp; Feeds shows the status of each feed.'}</td></tr>`

  function rankHtml (entries, opts = {}) {
    if (!entries.length) return '<div class="text-body-secondary small p-2">Nothing yet.</div>'
    const max = entries[0][1] || 1
    return entries.map(([name, n, sub], i) => `
      <div class="rank-item" data-rank="${esc(opts.kind)}" data-name="${esc(name)}">
        <div class="rank-top"><span>${esc(name)}</span><strong>${n}</strong></div>
        ${sub ? `<div class="rank-sub">${esc(sub)}</div>` : ''}
        <div class="rank-bar"><span style="width:${Math.max(4, n / max * 100)}%;background:${BAR_COLORS[i % BAR_COLORS.length]}"></span></div>
      </div>`).join('')
  }

//  Dashboard Rendering
  function renderKpis (list) {
    const countries = new Set(list.flatMap(a => a.victims))
    const actors = new Set(list.flatMap(a => a.actors.map(x => x.name)))
    const records = list.reduce((s, a) => s + a.data.records, 0)
    const gb = list.reduce((s, a) => s + a.data.gb, 0)
    const n = t => list.filter(a => a.tags.includes(t)).length
    const cards = [
      ['all', 'bi-shield-exclamation', '#dc3545', list.length, 'Attacks tracked', `${countries.size} ${countries.size === 1 ? 'country' : 'countries'} · ${actors.size} ${actors.size === 1 ? 'actor' : 'actors'}`],
      ['Data Breach', 'bi-database-exclamation', '#fd7e14', n('Data Breach'), 'Data breaches', 'leaks & exfiltration'],
      ['Ransomware', 'bi-lock-fill', '#dc3545', n('Ransomware'), 'Ransomware', 'extortion & encryption'],
      ['Industry Attack', 'bi-building-fill-exclamation', '#3b6fd8', n('Industry Attack'), 'Industry attacks', 'private sector'],
      ['Government Attack', 'bi-bank2', '#1aa6a6', n('Government Attack'), 'Government attacks', 'federal · state · local'],
      [null, 'bi-file-earmark-lock2-fill', '#8e44ad', fmtNum(records), 'Records exposed', gb ? fmtGB(gb) + ' stolen' : 'as reported']
    ]
    $('#kpis').innerHTML = cards.map(([t, ic, col, v, l, s]) => `
      <div class="col-6 col-md-4 col-xl-2"><div class="card kpi h-100" ${t ? `data-kpi="${esc(t)}"` : ''}><div class="card-body py-3">
        <i class="bi ${ic} kpi-icon" style="color:${col}"></i>
        <div class="kpi-label mt-1">${l}</div><div class="kpi-val" style="color:${col}">${v}</div><div class="kpi-sub">${s}</div>
      </div></div></div>`).join('')
  }

  function renderRank (list) {
    const el = $('#rankList')
    $$('#rankTabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === state.rankTab))
    $$('#rankRole button').forEach(b => b.classList.toggle('active', b.dataset.role === state.rankRole))
    $('#rankRole').classList.toggle('d-none', state.rankTab === 'industries')
    if (state.rankTab === 'countries') {
      const m = countBy(list.flatMap(a => state.rankRole === 'victims' ? a.victims : a.attackers))
      el.innerHTML = rankHtml(top(m, 30).map(([k, v]) => [k, v, '']), { kind: 'country' })
    } else if (state.rankTab === 'actors') {
      const m = new Map()
      list.forEach(a => a.actors.forEach(x => { const e = m.get(x.name) || { n: 0, origin: x.origin }; e.n++; m.set(x.name, e) }))
      el.innerHTML = rankHtml([...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 30).map(([k, v]) => [k, v.n, v.origin ? 'Origin: ' + v.origin : '']), { kind: 'actor' })
    } else {
      const m = countBy(list.flatMap(a => a.industries))
      el.innerHTML = rankHtml(top(m, 30).map(([k, v]) => [k, v, '']), { kind: 'industry' })
    }
  }

  let chart
  function renderChart (list) {
    const days = Math.min(state.range, 30)
    const labels = []; const keys = []
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 864e5)
      keys.push(d.toDateString()); labels.push(d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))
    }
    const datasets = TAGS.map(t => ({
      label: t, backgroundColor: TAG_COLORS[t], borderRadius: 2,
      data: keys.map(k => list.filter(a => a.tags.includes(t) && new Date(a.ts).toDateString() === k).length)
    }))
    const ctx = $('#myChart')
    if (chart) { chart.data.labels = labels; chart.data.datasets = datasets; chart.update(); return }
    chart = new Chart(ctx, {
      type: 'bar', data: { labels, datasets },
      options: {
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 11 } } }, tooltip: { boxPadding: 3 } },
        scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } }
      }
    })
  }

  function renderDataSummary (list) {
    const types = countBy(list.flatMap(a => a.data.types))
    const withRecords = list.filter(a => a.data.records).sort((a, b) => b.data.records - a.data.records).slice(0, 3)
    const t = top(types, 8)
    const max = t[0] ? t[0][1] : 1
    $('#dataSummary').innerHTML =
      (t.length ? t.map(([k, v], i) => `<div class="mb-2"><div class="d-flex justify-content-between small"><span>${esc(k)}</span><strong>${v}</strong></div>
        <div class="rank-bar"><span style="width:${v / max * 100}%;background:${BAR_COLORS[i % BAR_COLORS.length]}"></span></div></div>`).join('')
        : '<div class="small text-body-secondary">No data types disclosed in the current selection.</div>') +
      (withRecords.length ? '<hr class="my-2"><div class="small fw-semibold mb-1">Largest disclosed exposures</div>' +
        withRecords.map(a => `<div class="stat-line"><a class="text-decoration-none text-body text-truncate me-2" style="max-width:70%" href="${esc(a.link)}" target="_blank" rel="noopener noreferrer">${esc(a.title)}</a><strong>${fmtNum(a.data.records)}</strong></div>`).join('') : '')
  }

  function renderDashboard () {
    const list = attacks()
    renderKpis(list)
    renderRank(list)
    renderChart(list)
    renderDataSummary(list)
    $('#attackBody').innerHTML = tableRows(list, state.limit)
    $('#feedCount').textContent = `${Math.min(state.limit, list.length)} of ${list.length} shown`
    $('#moreBtn').classList.toggle('d-none', list.length <= state.limit)
    updateMap(list)
  }

// Map 
  const map = { ready: false, features: [], centroids: {}, svg: null, g: null, zoom: null, path: null, proj: null }

  async function initMap () {
    if (typeof d3 === 'undefined' || typeof topojson === 'undefined') { $('#mapMsg').textContent = 'Map libraries failed to load.'; return }
    try {
      const topo = await (await fetch(WORLD_URL)).json()
      map.features = topojson.feature(topo, topo.objects.countries).features
    } catch { $('#mapMsg').textContent = 'Could not load world map data.'; return }
    const svg = d3.select('#map')
    map.proj = d3.geoNaturalEarth1().fitSize([960, 500], { type: 'Sphere' })
    map.path = d3.geoPath(map.proj)
    map.g = svg.append('g')
    map.svg = svg
    map.g.selectAll('path.country').data(map.features).join('path')
      .attr('class', 'country').attr('d', map.path).attr('fill', '#e9ebf2')
      .on('mousemove', (e, d) => showTip(e, d))
      .on('mouseleave', () => $('#mapTip').classList.add('d-none'))
      .on('click', (e, d) => {
        const n = COUNTRY_BY_MAP[d.properties.name]
        if (n) { state.country = state.country === n ? null : n; renderAll() }
      })
    map.features.forEach(f => { map.centroids[f.properties.name] = d3.geoCentroid(f) })
    map.centroids['United States of America'] = [-98, 39]
    map.arcs = map.g.append('g'); map.pulses = map.g.append('g')
    map.zoom = d3.zoom().scaleExtent([1, 8]).on('zoom', e => map.g.attr('transform', e.transform))
    svg.call(map.zoom)
    $('#zoomIn').onclick = () => svg.transition().call(map.zoom.scaleBy, 1.6)
    $('#zoomOut').onclick = () => svg.transition().call(map.zoom.scaleBy, 1 / 1.6)
    $('#mapMsg').classList.add('d-none')
    map.ready = true
    updateMap(attacks())
  }

  let mapCounts = { v: new Map(), a: new Map() }
  function showTip (e, d) {
    const n = COUNTRY_BY_MAP[d.properties.name]
    const tip = $('#mapTip')
    const box = $('.map-wrap').getBoundingClientRect()
    const v = n ? mapCounts.v.get(n) || 0 : 0
    const a = n ? mapCounts.a.get(n) || 0 : 0
    tip.innerHTML = `<strong>${esc(n || d.properties.name)}</strong><br>Victim reports: ${v}<br>Attacker attributions: ${a}`
    tip.style.left = (e.clientX - box.left + 12) + 'px'
    tip.style.top = (e.clientY - box.top + 12) + 'px'
    tip.classList.remove('d-none')
  }

  function updateMap (list) {
    if (!map.ready) return
    const v = countBy(list.flatMap(a => a.victims))
    const at = countBy(list.flatMap(a => a.attackers))
    mapCounts = { v, a: at }
    const maxV = Math.max(1, ...v.values()); const maxA = Math.max(1, ...at.values())
    const mode = state.mapMode
    map.g.selectAll('path.country')
      .attr('fill', d => {
        const n = COUNTRY_BY_MAP[d.properties.name]
        const cv = mode !== 'attackers' ? v.get(n) || 0 : 0
        const ca = mode !== 'victims' ? at.get(n) || 0 : 0
        if (cv && ca) return d3.interpolateRgb('#d9b8e6', '#8e44ad')(Math.max(cv / maxV, ca / maxA))
        if (cv) return d3.interpolateRgb('#f6b8bf', '#c0202f')(cv / maxV)
        if (ca) return d3.interpolateRgb('#fdd0a8', '#e8590c')(ca / maxA)
        return '#e9ebf2'
      })
      .style('stroke', d => COUNTRY_BY_MAP[d.properties.name] === state.country ? '#141a29' : null)
    // attacker -> victim arcs
    const pairs = new Map()
    list.forEach(a => a.attackers.forEach(x => a.victims.forEach(y => { if (x !== y) { const k = x + '|' + y; pairs.set(k, (pairs.get(k) || 0) + 1) } })))
    const arcs = top(pairs, 40)
    const mapName = n => COUNTRIES.find(c => c.n === n)?.m
    map.arcs.selectAll('path').data(mode === 'both' || mode === 'attackers' ? arcs : []).join('path')
      .attr('class', 'arc')
      .attr('d', ([k]) => {
        const [x, y] = k.split('|')
        const p = map.centroids[mapName(x)]; const q = map.centroids[mapName(y)]
        return p && q ? map.path({ type: 'LineString', coordinates: [p, q] }) : null
      })
    // pulsing markers on top victims
    const pts = top(v, 12).map(([n, c]) => ({ n, c, p: map.centroids[mapName(n)] })).filter(d => d.p)
    map.pulses.selectAll('circle').data(mode === 'attackers' ? [] : pts).join('circle')
      .attr('class', 'pulse').attr('r', d => 5 + Math.sqrt(d.c) * 3)
      .attr('cx', d => map.proj(d.p)[0]).attr('cy', d => map.proj(d.p)[1])
  }


  //Render for: victims / attackers / trending / tools
  function renderVictims () {
    const list = attacks()
    const byC = new Map()
    list.forEach(a => a.victims.forEach(c => {
      const e = byC.get(c) || { n: 0, ind: [], rec: 0 }
      e.n++; e.ind.push(...a.industries); e.rec += a.data.records; byC.set(c, e)
    }))
    $('#victimCountries').innerHTML = [...byC.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 40).map(([c, e]) => `
      <tr class="rank-item-row" role="button" data-rank="country" data-name="${esc(c)}"><td>${esc(c)}</td><td>${e.n}</td>
      <td>${top(countBy(e.ind), 2).map(([k]) => `<span class="chip">${esc(k)}</span>`).join('')}</td><td>${e.rec ? fmtNum(e.rec) : '—'}</td></tr>`).join('') ||
      '<tr><td colspan="4" class="text-body-secondary text-center py-3">No victims in this selection.</td></tr>'
    $('#victimIndustries').innerHTML = rankHtml(top(countBy(list.flatMap(a => a.industries)), 20).map(([k, v]) => [k, v, '']), { kind: 'industry' })
    $('#victimBody').innerHTML = tableRows(list, 50)
  }

  function renderAttackers () {
    const list = attacks()
    const m = new Map()
    list.forEach(a => a.actors.forEach(x => {
      const e = m.get(x.name) || { n: 0, origin: x.origin, v: [], i: [], last: 0 }
      e.n++; e.v.push(...a.victims); e.i.push(...a.industries); e.last = Math.max(e.last, a.ts); m.set(x.name, e)
    }))
    $('#actorBody').innerHTML = [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 50).map(([name, e]) => `
      <tr role="button" data-rank="actor" data-name="${esc(name)}"><td class="fw-semibold">${esc(name)}</td><td>${esc(e.origin || '—')}</td><td>${e.n}</td>
      <td>${top(countBy(e.v), 3).map(([k]) => `<span class="chip">${esc(k)}</span>`).join('') || '—'}</td>
      <td>${top(countBy(e.i), 2).map(([k]) => `<span class="chip">${esc(k)}</span>`).join('') || '—'}</td><td>${ago(e.last)}</td></tr>`).join('') ||
      '<tr><td colspan="6" class="text-body-secondary text-center py-3">No named threat actors in this selection.</td></tr>'
    $('#attackerCountries').innerHTML = rankHtml(top(countBy(list.flatMap(a => a.attackers)), 20).map(([k, v]) => [k, v, '']), { kind: 'country' })
    $('#attackerBody').innerHTML = tableRows(list.filter(a => a.actors.length || a.attackers.length), 50)
  }

  function renderTrending () {
    const items = inRange()
    const sources = [...new Set(state.raw.map(a => a.source))].sort()
    $('#trendSource').innerHTML = '<option value="all">All sources</option>' + sources.map(s => `<option ${state.trendSource === s ? 'selected' : ''}>${esc(s)}</option>`).join('')
    $('#trendSort').value = state.trendSort
    const ent = new Map()
    const entsOf = a => [
      ...a.actors.map(x => x.name), ...a.cves,
      ...TREND_TERMS.filter(t => new RegExp(`\\b${escRe(t)}\\b`, t === 'AI' ? '' : 'i').test(a.text))
    ]
    items.forEach(a => { a._ents = entsOf(a); a._ents.forEach(e => ent.set(e, (ent.get(e) || 0) + 1)) })
    const hot = top(ent, 14).filter(([, n]) => n > 1)
    $('#trendChips').innerHTML = hot.map(([k, n]) => `<span class="chip trend-chip" data-q="${esc(k)}">${esc(k)} · ${n}</span>`).join('') || '<span class="small text-body-secondary">Not enough overlapping coverage yet.</span>'
    const q = state.q.trim().toLowerCase()
    let list = items.filter(a => (state.trendSource === 'all' || a.source === state.trendSource) && (!q || a.text.toLowerCase().includes(q)))
    const score = a => a._ents.reduce((s, e) => s + (ent.get(e) || 0), 0) + (a.isAttack ? 2 : 0) - (Date.now() - a.ts) / 864e5 * 0.3
    list = state.trendSort === 'date' ? list.sort((a, b) => b.ts - a.ts) : list.sort((a, b) => score(b) - score(a))
    $('#trendList').innerHTML = list.slice(0, 36).map(a => `
      <div class="col-md-6 col-xl-4"><div class="card news-card h-100"><div class="card-body">
        <div class="small text-body-secondary mb-1">${esc(a.source)} · ${ago(a.ts)}</div>
        <a class="title" href="${esc(a.link)}" target="_blank" rel="noopener noreferrer">${esc(a.title)}</a>
        <p class="mt-2 mb-2 text-body-secondary">${esc(a.desc.slice(0, 180))}${a.desc.length > 180 ? '…' : ''}</p>
        ${a.tags.map(t => `<span class="${tagClass(t)}">${esc(t)}</span>`).join('')}
        ${a.victims.slice(0, 2).map(c => `<span class="chip">${esc(c)}</span>`).join('')}
      </div></div></div>`).join('') || '<div class="col-12 text-body-secondary">No stories match.</div>'
  }

  function renderTools () {
    $('#feedBody').innerHTML = state.feeds.map((f, i) => {
      const s = state.status[f.url]
      const st = !f.enabled ? '<span class="text-body-secondary">Disabled</span>'
        : !s ? '<span class="text-body-secondary">Not loaded</span>'
        : s.ok ? `<span class="text-success">OK · ${s.count} items</span>`
        : `<span class="text-danger" title="${esc(s.err)}">Failed</span>`
      return `<tr><td><input type="checkbox" class="form-check-input" data-feed-toggle="${i}" ${f.enabled ? 'checked' : ''} aria-label="Enable ${esc(f.name)}"></td>
        <td><div class="fw-semibold">${esc(f.name)}</div><div class="text-body-secondary text-break">${esc(f.url)}</div></td><td>${st}</td>
        <td>${f.builtin ? '' : `<button class="btn btn-sm btn-link text-danger p-0" data-feed-remove="${i}">Remove</button>`}</td></tr>`
    }).join('')
  }

  //Router + Render 
  const TITLES = { dashboard: 'Dashboard', victims: 'Victims', attackers: 'Attackers', trending: 'Trending news', tools: 'Tools' }
  function renderAll () {
    const v = state.view
    $$('[data-view]').forEach(s => s.classList.toggle('d-none', s.dataset.view !== v))
    $$('[data-nav]').forEach(a => { a.classList.toggle('active', a.dataset.nav === v); a.toggleAttribute('aria-current', a.dataset.nav === v) })
    $('#viewTitle').textContent = TITLES[v]
    $('#filterBar').classList.toggle('d-none', !['dashboard', 'victims', 'attackers'].includes(v))
    renderFilterBar()
    if (v === 'dashboard') renderDashboard()
    if (v === 'victims') renderVictims()
    if (v === 'attackers') renderAttackers()
    if (v === 'trending') renderTrending()
    if (v === 'tools') renderTools()
    const n = state.raw.filter(a => a.isAttack).length
    if (!state.loading) setStatus(state.updated ? `${state.raw.length} stories · ${n} attacks · updated ${ago(state.updated)}` : 'No data yet')
    $('#sideStats').innerHTML = `<div class="stat-line text-white-50"><span>Feeds on</span><span>${state.feeds.filter(f => f.enabled).length}</span></div>
      <div class="stat-line text-white-50"><span>Feeds OK</span><span>${Object.values(state.status).filter(s => s.ok).length}</span></div>
      <div class="stat-line text-white-50"><span>Attacks found</span><span>${n}</span></div>
      <div class="stat-line text-white-50"><span>Updated</span><span>${state.updated ? ago(state.updated) : '—'}</span></div>`
  }

  function route () {
    const h = location.hash.replace('#', '')
    state.view = TITLES[h] ? h : 'dashboard'
    renderAll()
    if (state.view === 'dashboard' && map.ready) updateMap(attacks())
    const oc = bootstrap.Offcanvas.getInstance($('#sidebarMenu')); if (oc) oc.hide()
  }

  // Events
  function csv (list) {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`
    const rows = [['Date', 'Title', 'Source', 'Link', 'Types', 'Victim countries', 'Attacker countries', 'Actors', 'Industries', 'Records', 'Data (GB)', 'Data types']]
    list.forEach(a => rows.push([new Date(a.ts).toISOString(), a.title, a.source, a.link, a.tags.join('; '), a.victims.join('; '), a.attackers.join('; '), a.actors.map(x => x.name).join('; '), a.industries.join('; '), a.data.records || '', a.data.gb ? a.data.gb.toFixed(1) : '', a.data.types.join('; ')]))
    return rows.map(r => r.map(q).join(',')).join('\n')
  }
  function download () {
    const blob = new Blob([csv(attacks())], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = `cyber-attacks-${new Date().toISOString().slice(0, 10)}.csv`
    a.click(); URL.revokeObjectURL(a.href)
  }
  const defang = s => s.replace(/https?:\/\//gi, m => m.toLowerCase().replace('http', 'hxxp')).replace(/\./g, '[.]').replace(/@/g, '[@]')

  function bind () {
    window.addEventListener('hashchange', route)
    const te = $('#toolsExport'); if (te) te.onclick = download // optional: only if the page has the button
    $('#typeGroup').onclick = e => { const b = e.target.closest('[data-type]'); if (b) { state.type = b.dataset.type; renderAll() } }
    $('#industrySel').onchange = e => { state.industry = e.target.value; renderAll() }
    $('#rangeSel').onchange = e => { state.range = +e.target.value; renderAll() }
    $('#scopeSel').onchange = e => { state.us = e.target.value === 'us'; renderAll() }
    $('#sortSel').onchange = e => { state.sort = e.target.value; renderAll() }
    let t
    const sb = $('#searchBox')
    if (sb) sb.oninput = e => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value; renderAll() }, 200) }
    $('#moreBtn').onclick = () => { state.limit += 25; renderAll() }
    $('#mapMode').onclick = e => {
      const b = e.target.closest('[data-mode]'); if (!b) return
      state.mapMode = b.dataset.mode
      $$('#mapMode button').forEach(x => x.classList.toggle('active', x === b)); updateMap(attacks())
    }
    $('#rankTabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { state.rankTab = b.dataset.tab; renderAll() } }
    $('#rankRole').onclick = e => { const b = e.target.closest('[data-role]'); if (b) { state.rankRole = b.dataset.role; renderAll() } }
    $('#kpis').onclick = e => { const k = e.target.closest('[data-kpi]'); if (k) { state.type = k.dataset.kpi; renderAll() } }
    $('#activeFilters').onclick = e => {
      const c = e.target.closest('[data-clear]'); if (!c) return
      const k = c.dataset.clear
      if (k === 'q') { state.q = ''; setSearch('') } else state[k] = null
      renderAll()
    }
    // click a country/actor/industry in any ranking list
    document.addEventListener('click', e => {
      const r = e.target.closest('[data-rank]'); if (!r) return
      const kind = r.dataset.rank; const name = r.dataset.name
      if (kind === 'country') state.country = state.country === name ? null : name
      if (kind === 'actor') state.actor = state.actor === name ? null : name
      if (kind === 'industry') state.ind = state.ind === name ? null : name
      renderAll()
    })
    $('#trendChips').onclick = e => { const c = e.target.closest('[data-q]'); if (c) { state.q = c.dataset.q; setSearch(state.q); renderAll() } }
    $('#trendSource').onchange = e => { state.trendSource = e.target.value; renderAll() }
    $('#trendSort').onchange = e => { state.trendSort = e.target.value; renderAll() }

    $('#addFeedForm').onsubmit = async e => {
      e.preventDefault()
      const url = $('#feedUrl').value.trim()
      const name = $('#feedName').value.trim() || new URL(url).hostname.replace(/^www\./, '')
      const msg = $('#feedMsg')
      if (state.feeds.some(f => f.url === url)) { msg.innerHTML = '<span class="text-warning">That feed is already in the list.</span>'; return }
      msg.textContent = 'Testing feed…'
      try {
        const feed = { name, url, enabled: true, builtin: false }
        const items = parseFeed(await fetchFeedText(url), feed)
        state.feeds.push(feed); saveFeeds()
        state.status[url] = { ok: true, count: items.length }
        setRaw([...state.raw.map(({ title, link, desc, ts, source }) => ({ title, link, desc, ts, source })), ...items])
        msg.innerHTML = `<span class="text-success">Added “${esc(name)}” with ${items.length} items.</span>`
        e.target.reset(); renderAll()
      } catch (err) {
        msg.innerHTML = `<span class="text-danger">Couldn't read that feed (${esc(err.message)}). Use the RSS/Atom URL, not the site's home page.</span>`
      }
    }
    $('#feedBody').onclick = e => {
      const rm = e.target.closest('[data-feed-remove]')
      if (rm) { const f = state.feeds.splice(+rm.dataset.feedRemove, 1)[0]; delete state.status[f.url]; saveFeeds(); renderTools() }
    }
    $('#feedBody').onchange = e => {
      const tg = e.target.closest('[data-feed-toggle]')
      if (tg) { state.feeds[+tg.dataset.feedToggle].enabled = tg.checked; saveFeeds(); renderTools() }
    }
    const dIn = $('#defangIn'); const dOut = $('#defangOut')
    if (dIn && dOut) dIn.oninput = e => { dOut.value = defang(e.target.value) } // optional
    const cc = $('#clearCache'); if (cc) cc.onclick = () => { store.del('cyd.items'); store.del('cyd.feeds'); location.reload() } // optional
  }

  /* ====================================================================
   BOOT
   * ==================================================================== */
  loadFeedList()
  bind()
  const cached = store.get('cyd.items', null)
  if (cached && cached.items) { setRaw(cached.items); state.updated = cached.ts }
  route()
  initMap()
  refresh()
  setInterval(() => refresh(), REFRESH_MS)
})()