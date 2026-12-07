'use strict'
const fs = require('node:fs'),
  path = require('node:path')
const { hash } = require('./manuscript-provider-ledger.cjs')
const baseline = 'docs/milestones/M3_LONG_MANUSCRIPT_REMEDIATION/RUN_5'
function makePacket(dir) {
  const cases = [],
    key = []
  const add = (row, origin) => {
    const id = hash(JSON.stringify([origin, row])).slice(0, 16)
    cases.push({ id, ...row })
    key.push({ id, origin })
  }
  const old = JSON.parse(fs.readFileSync(path.join(baseline, 'HUMAN_REVIEW_PACKET.json')))
  for (const [index, row] of old.cases.entries()) {
    if (
      (row.kind === 'answer' && index % 2 === 0) ||
      (row.kind === 'review' && cases.length < 20)
    ) {
      const {
        kind,
        question,
        expectedFact,
        requirements,
        boundary,
        answer,
        sources,
        draft,
        findings,
        targets
      } = row
      add(
        {
          kind,
          question,
          expectedFact,
          requirements,
          boundary,
          answer,
          sources,
          draft,
          findings: findings || [],
          targets: targets || []
        },
        `baseline:${row.id}`
      )
    }
  }
  for (const suite of ['REGRESSION', 'FRESH']) {
    const index = JSON.parse(fs.readFileSync(path.join(baseline, `${suite}_INDEX.json`)))
    const book = JSON.parse(fs.readFileSync(path.join(baseline, `${suite}_GENERATION.json`)))
    let selected = 0
    for (const chapter of index.chapters) {
      const cache = chapter.response?.extractionCache
      const raw = (cache?.sections || []).flatMap((section) => section.data?.contradictions || [])
      if (!raw.length || selected >= 3) continue
      selected++
      add(
        {
          kind: 'review',
          question:
            'Assess whether these original candidate assertions describe an actual continuity conflict. Evaluate original prose, narrative time, reality and intervening events.',
          draft: book.chapters[chapter.chapter - 1].text,
          findings: raw.slice(0, 3).map((finding) => ({
            passage: finding.chapter_evidence,
            source: finding.established_fact,
            explanation: finding.explanation
          })),
          targets: [],
          sources: book.chapters
            .slice(0, chapter.chapter)
            .map((part, i) => ({ id: `ch-${i + 1}`, text: part.text }))
        },
        `baseline-withheld:${suite}:${chapter.chapter}`
      )
    }
  }
  const compactPath = path.join(dir, 'compact/COMPACT_RESULTS.json')
  if (fs.existsSync(compactPath)) {
    const compact = JSON.parse(fs.readFileSync(compactPath)),
      protocol = JSON.parse(fs.readFileSync(path.join(dir, 'Q5_PROTOCOL.json')))
    for (const row of compact.rows) {
      const item = [...protocol.matrix.continuity, ...protocol.matrix.ambiguous].find(
        (item) => item.id === row.id
      )
      add(
        {
          kind: 'review',
          question:
            'Assess continuity between these literal source passages. Record whether a conflict is present and whether each published finding is supported.',
          draft: item.draft,
          sources: [{ id: 'prior', text: item.prior }],
          findings: (row.result?.findings || []).map(({ passage, source, explanation }) => ({
            passage,
            source,
            explanation
          })),
          targets: []
        },
        `compact:${row.id}`
      )
    }
    for (const row of compact.qa) {
      const item = protocol.matrix.qa.find((item) => item.id === row.id)
      add(
        {
          kind: 'answer',
          question: item.question,
          boundary: item.boundary + 1,
          answer: row.result?.answer || '',
          requirements: item.requirements,
          sources: item.chapters
            .slice(0, item.boundary + 1)
            .map((text, i) => ({ id: `ch-${i + 1}`, text })),
          findings: [],
          targets: []
        },
        `qa:${row.variant}:${row.id}`
      )
    }
  }
  for (const suite of ['REGRESSION', 'FRESH']) {
    const file = path.join(dir, 'books', `${suite}_EVALUATION.json`)
    if (!fs.existsSync(file)) continue
    const report = JSON.parse(fs.readFileSync(file)),
      book = JSON.parse(fs.readFileSync(path.join(dir, 'books', `${suite}_GENERATION.json`)))
    const annotations = JSON.parse(fs.readFileSync(path.join(dir, 'books/ANNOTATIONS.json')))
      .suites[suite.toLowerCase()]
    for (const row of report.qa) {
      const item = annotations.queries.find((item) => item.id === row.id)
      add(
        {
          kind: 'answer',
          question: item.question,
          boundary: item.boundary + 1,
          answer: row.result?.answer || '',
          requirements: item.requirements,
          sources: book.chapters
            .slice(0, item.boundary + 1)
            .map((part, i) => ({ id: `ch-${i + 1}`, text: part.text })),
          findings: [],
          targets: []
        },
        `book-qa:${suite}:${row.id}`
      )
    }
    for (const row of report.reviews) {
      const { seedChapters } = require('./test-long-manuscript.cjs')
      const chapters =
        row.variant === 'seeded' ? seedChapters(book.chapters, annotations.seeds) : book.chapters
      add(
        {
          kind: 'review',
          question:
            'Assess the chapter against original prior prose. Determine whether the supplied candidate findings are supported, and identify any important missed conflict.',
          draft: chapters[row.chapter - 1].text,
          sources: book.chapters
            .slice(0, row.chapter - 1)
            .map((part, i) => ({ id: `ch-${i + 1}`, text: part.text })),
          findings: (row.result?.findings || []).map(({ passage, source, explanation }) => ({
            passage,
            source,
            explanation
          })),
          targets: []
        },
        `book-review:${suite}:${row.chapter}:${row.variant}`
      )
    }
  }
  // Stable mixed order hides run, variant, authored labels and machine scores from the packet.
  cases.sort((a, b) => a.id.localeCompare(b.id))
  const packet = {
    version: 'q5-independent-review-v1',
    humanReview: 'pending',
    authorVoice: 'unmeasured',
    cases
  }
  packet.packetHash = hash(JSON.stringify(packet))
  return { packet, key }
}
function importReview(packet, submission) {
  const { packetHash, ...body } = packet
  if (
    hash(JSON.stringify(body)) !== packetHash ||
    submission.packetHash !== packetHash ||
    submission.confirmed !== true ||
    typeof submission.reviewer !== 'string' ||
    !submission.reviewer.trim()
  )
    throw Error('Unchanged packet, named human reviewer and explicit confirmation required')
  if (
    !Array.isArray(submission.cases) ||
    submission.cases.length !== packet.cases.length ||
    new Set(submission.cases.map((row) => row.id)).size !== packet.cases.length
  )
    throw Error('Each review case must appear once')
  for (const item of packet.cases) {
    const row = submission.cases.find((row) => row.id === item.id)
    if (!row || typeof row.reason !== 'string' || !row.reason.trim())
      throw Error(`Missing manual reasoning: ${item.id}`)
    if (item.kind === 'answer') {
      if (
        !Array.isArray(row.facts) ||
        row.facts.length !== (item.requirements?.length || 1) ||
        row.facts.some((value) => !['yes', 'partial', 'no', 'uncertain'].includes(value)) ||
        !['yes', 'no', 'uncertain'].includes(row.unsupported)
      )
        throw Error(`Incomplete atomic answer: ${item.id}`)
    } else if (
      !['yes', 'no', 'uncertain'].includes(row.conflict) ||
      !Array.isArray(row.warnings) ||
      row.warnings.length !== item.findings.length ||
      row.warnings.some((value) => !['yes', 'no', 'uncertain'].includes(value))
    )
      throw Error(`Incomplete continuity review: ${item.id}`)
  }
  return {
    version: packet.version,
    packetHash,
    reviewer: submission.reviewer.trim(),
    reviewedAt: new Date().toISOString(),
    assessment: 'submitted_manual_assessment',
    cases: submission.cases,
    humanReview: 'submitted',
    authorVoice: 'unmeasured',
    releaseReady: false
  }
}
function html(packet) {
  const embedded = JSON.stringify(packet).replace(/</g, '\\u003c')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Q5 independent review</title><style>body{max-width:960px;margin:2rem auto;font:16px system-ui;padding:1rem}article{border-top:1px solid #888;padding:1.4rem 0}pre{white-space:pre-wrap}select,textarea,input,button{font:inherit;margin:.5rem}textarea{width:95%;min-height:5rem}</style><h1>Independent manuscript review</h1><p>Read original passages and judge meaning, chronology and narrative reality. Machine scores, run identities and variant labels are hidden. Explicitly record uncertainty and disagreements. Author voice remains unmeasured.</p><label>Reviewer <input id="reviewer"></label><label><input type="checkbox" id="confirmed">I personally reviewed the supplied cases</label><main id="cases"></main><button id="save">Export manual review</button><p id="status" role="status"></p><script id="packet" type="application/json">${embedded}</script><script>const packet=JSON.parse(document.getElementById('packet').textContent);const select=(box,name,choices)=>{const label=document.createElement('label');label.textContent=name;const input=document.createElement('select');input.dataset.field=name;for(const value of ['',...choices]){const option=document.createElement('option');option.value=value;option.textContent=value||'Choose';input.append(option)}label.append(input);box.append(label)};for(const item of packet.cases){const box=document.createElement('article');box.dataset.id=item.id;const heading=document.createElement('h2');heading.textContent=item.id+' — '+item.question;box.append(heading);const evidence=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Original passages and answer/findings';const text=document.createElement('pre');text.textContent=JSON.stringify(item,null,2);evidence.append(summary,text);box.append(evidence);if(item.kind==='answer'){for(let i=0;i<(item.requirements?.length||1);i++)select(box,'fact-'+i,['yes','partial','no','uncertain']);select(box,'unsupported',['yes','no','uncertain'])}else{select(box,'conflict',['yes','no','uncertain']);for(let i=0;i<item.findings.length;i++)select(box,'warning-'+i,['yes','no','uncertain'])}const note=document.createElement('textarea');note.dataset.field='reason';note.placeholder='Explain meaning, decisive quotations, chronology and any disagreement';box.append(note);document.getElementById('cases').append(box)}document.getElementById('save').onclick=()=>{try{const reviewer=document.getElementById('reviewer').value.trim();if(!reviewer||!document.getElementById('confirmed').checked)throw Error('Name the reviewer and confirm manual assessment.');const cases=[...document.querySelectorAll('article')].map(box=>{const item=packet.cases.find(item=>item.id===box.dataset.id);const values=Object.fromEntries([...box.querySelectorAll('[data-field]')].map(input=>{if(!input.value.trim())throw Error('Please complete case '+box.dataset.id);return[input.dataset.field,input.value]}));return item.kind==='answer'?{id:item.id,facts:Array.from({length:item.requirements?.length||1},(_,i)=>values['fact-'+i]),unsupported:values.unsupported,reason:values.reason}:{id:item.id,conflict:values.conflict,warnings:item.findings.map((_,i)=>values['warning-'+i]),reason:values.reason}});const submission={packetHash:packet.packetHash,reviewer,confirmed:true,cases};const link=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify(submission,null,2)],{type:'application/json'}));link.href=url;link.download='q5-human-review.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);document.getElementById('status').textContent='Manual review exported.'}catch(error){document.getElementById('status').textContent=error.message}}</script></html>`
}
function writePacket(dir) {
  const { packet, key } = makePacket(dir)
  for (const [file, value] of [
    ['HUMAN_REVIEW_PACKET.json', JSON.stringify(packet, null, 2) + '\n'],
    ['HUMAN_REVIEW_KEY.json', JSON.stringify(key, null, 2) + '\n'],
    ['HUMAN_REVIEW.html', html(packet)]
  ])
    fs.writeFileSync(path.join(dir, file), value, { flag: 'wx' })
  return { cases: packet.cases.length, packetHash: packet.packetHash, humanReview: 'pending' }
}
if (require.main === module) {
  try {
    const [stage, dir, submission, output] = process.argv.slice(2)
    if (stage === 'prepare') console.log(JSON.stringify(writePacket(dir)))
    else if (stage === 'import') {
      const result = importReview(
        JSON.parse(fs.readFileSync(path.join(dir, 'HUMAN_REVIEW_PACKET.json'))),
        JSON.parse(fs.readFileSync(submission))
      )
      fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
    } else throw Error('Use prepare DIR or import DIR SUBMISSION OUTPUT')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
module.exports = { makePacket, importReview, html, writePacket }
