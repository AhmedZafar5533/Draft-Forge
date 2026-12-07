'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { createHash, randomInt } = require('node:crypto')
const quality = require('../server/src/services/qualityEvaluation')
const fixtures = require('../test/fixtures/ai-execution-quality.cjs')
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
function createPacket(report, voicePairs = []) {
  const rows = report.rows
    .filter((row) => row.answer)
    .map((row) => {
      const fixture = (report.suiteFixtures || fixtures).find((item) => item.id === row.id)
      if (!fixture) throw new Error(`Unknown reviewed case: ${row.id}`)
      return {
        id: row.id,
        question: fixture.question,
        sources: quality.claimSources(fixture),
        annotations: quality.annotations(fixture),
        answer: row.answer
      }
    })
  if (new Set(rows.map((row) => row.id)).size !== rows.length)
    throw new Error('Duplicate reviewed case')
  const voiceKey = {},
    fingerprints = new Set(),
    ids = new Set()
  const voice = voicePairs.map((pair) => {
    if (
      !pair.id ||
      ids.has(pair.id) ||
      pair.origin !== 'author' ||
      !pair.reference?.trim() ||
      !pair.task?.trim() ||
      !pair.baseline?.trim() ||
      !pair.current?.trim()
    )
      throw new Error('Voice pairs require unique IDs, author reference, task and both drafts')
    const fingerprint = hash([pair.task, pair.reference, pair.baseline, pair.current])
    if (fingerprints.has(fingerprint)) throw new Error('Duplicate voice comparison')
    fingerprints.add(fingerprint)
    ids.add(pair.id)
    const currentSide = randomInt(2) ? 'A' : 'B'
    voiceKey[pair.id] = currentSide
    return {
      id: pair.id,
      task: pair.task,
      reference: pair.reference,
      A: currentSide === 'A' ? pair.current : pair.baseline,
      B: currentSide === 'B' ? pair.current : pair.baseline
    }
  })
  const packet = { version: 'm3-human-review-v1', policies: report.policies, rows, voice }
  packet.packetHash = hash(packet)
  return { packet, voiceKey }
}
function importReview(packet, voiceKey, submission) {
  const { packetHash, ...content } = packet
  if (hash(content) !== packetHash) throw new Error('Review packet content changed')
  if (
    submission.packetHash !== packet.packetHash ||
    !submission.reviewer?.trim() ||
    submission.confirmed !== true
  )
    throw new Error(
      'Review must name the reviewer, confirm manual assessment and match this packet'
    )
  if (
    !Array.isArray(submission.rows) ||
    submission.rows.length !== packet.rows.length ||
    new Set(submission.rows.map((row) => row.id)).size !== packet.rows.length
  )
    throw new Error('Every case must be reviewed exactly once')
  const rows = packet.rows.map((row) => {
    const input = submission.rows.find((item) => item.id === row.id)
    if (!input) throw new Error(`Missing review: ${row.id}`)
    const fixture = {
      sources: row.sources.filter(
        (source) => !['outline', 'author_instructions'].includes(source.sourceType)
      ),
      author: row.sources.find((source) => source.id === 'author')?.text,
      outline: row.sources.some((source) => source.id === 'outline')
        ? { text: row.sources.find((source) => source.id === 'outline').text }
        : null,
      expected: row.annotations.facts.map(() => []),
      factDescriptions: row.annotations.facts.map((fact) => fact.text),
      expectedConflicts: row.annotations.conflicts,
      conflicts: row.annotations.conflicts.map((conflict) => conflict.id),
      beats: row.annotations.beats,
      forbidden: []
    }
    const judgement = input.judgement
    const scores = quality.semanticScore(fixture, row.answer, judgement)
    return { id: row.id, answerHash: hash(row.answer), judgement, scores }
  })
  const voiceAnswers = submission.voice || []
  if (
    voiceAnswers.length !== packet.voice.length ||
    new Set(voiceAnswers.map((row) => row.id)).size !== packet.voice.length
  )
    throw new Error('Every voice comparison must be answered exactly once')
  if (packet.voice.length && submission.authorReferenceConfirmed !== true)
    throw new Error('Voice references must be confirmed as representative author writing')
  const voiceRows = packet.voice.map((pair) => {
    const answer = voiceAnswers.find((row) => row.id === pair.id)
    if (
      !answer ||
      !['A', 'B', 'tie', 'neither'].includes(answer.preference) ||
      !['A', 'B'].includes(voiceKey[pair.id])
    )
      throw new Error('Invalid blinded voice comparison')
    return {
      id: pair.id,
      preference: answer.preference,
      currentPreferred: answer.preference === voiceKey[pair.id]
    }
  })
  const sum = (key) => rows.reduce((total, row) => total + row.scores[key], 0)
  const ratio = (a, b) => (sum(b) ? sum(a) / sum(b) : null)
  const voicePreference =
    voiceRows.length >= 20
      ? voiceRows.filter((row) => row.currentPreferred).length / voiceRows.length
      : null
  return {
    version: packet.version,
    packetHash: packet.packetHash,
    reviewedAt: new Date().toISOString(),
    reviewer: submission.reviewer.trim(),
    assessment: 'human_submitted',
    rows,
    voice: voiceRows,
    metrics: {
      semanticClaimAccuracy: ratio('supportedClaims', 'claims'),
      annotatedFactRecall: ratio('recalledFacts', 'expectedFacts'),
      contradictionPrecision: ratio('truePositiveConflicts', 'predictedConflicts'),
      contradictionRecall: ratio('truePositiveConflicts', 'expectedConflicts'),
      outlineBeatAdherence: ratio('coveredOutlineBeats', 'outlineBeats'),
      unapprovedConsequentialAdditions: sum('consequentialAdditions'),
      humanVoicePreference: voicePreference
    },
    voiceStatus: voiceRows.length >= 20 ? 'measured' : 'pending_at_least_20_author_comparisons',
    releaseReady: false
  }
}
function reviewHtml(packet) {
  // No external scripts, data uploads or evaluation results shown to reviewers.
  const embedded = JSON.stringify(packet)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>M3 author quality review</title><style>body{max-width:950px;margin:32px auto;padding:0 20px;font:16px/1.6 system-ui;color:#20242c;background:#faf9f6}article{padding:24px;margin:20px 0;background:white;border:1px solid #ddd;border-radius:12px}pre{white-space:pre-wrap;font:inherit;background:#f3f2ed;padding:12px}label{display:block;margin:12px 0}select,input,textarea,button{font:inherit;padding:8px;max-width:100%}blockquote{border-left:3px solid #aaa;padding-left:12px}button{cursor:pointer}#status{white-space:pre-wrap}</style><h1>M3 author quality review</h1><p>This page works locally and sends nothing anywhere. Assess the source meaning, deliberate author choices and draft outcomes. Model scores are hidden. Quotes can be genuine while the claim is wrong. A voice match needs representative writing from the author.</p><label>Your name <input id="reviewer" required></label><label><input type="checkbox" id="confirmed"> I have manually assessed every case below.</label><div id="cases"></div><div id="voices"></div><label><input type="checkbox" id="authorReference"> Voice references are representative passages written by the author.</label><button id="save">Download completed review</button><p id="status" role="status"></p><script id="packet" type="application/json">${embedded}</script><script>
const packet=JSON.parse(document.getElementById('packet').textContent);
const el=(tag,text,parent)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;if(parent)parent.append(node);return node};
const choices=new Map();
function select(id,label,options,parent){const wrap=el('label',label+' ',parent);const field=el('select',null,wrap);field.required=true;for(const [value,text] of [['','Choose…'],...options]){const option=el('option',text,field);option.value=value}choices.set(id,field);return field}
for(const row of packet.rows){const box=el('article',null,document.getElementById('cases'));el('h2',row.id,box);el('p',row.question,box);const evidence=el('details',null,box);el('summary','Source evidence and approved instructions',evidence);for(const source of row.sources){el('strong',source.id+' · '+source.sourceType,evidence);el('pre',source.text,evidence)}if(row.answer.draft){el('h3','Draft',box);el('pre',row.answer.draft,box)}row.answer.claims.forEach((claim,index)=>{el('p',claim.text,box);el('blockquote',claim.sourceId+': '+claim.quote,box);select(row.id+':claim:'+index,'Does this evidence support this claim in meaning?',[['true','Supported'],['false','Unsupported, stronger than evidence, or uncertain']],box)});for(const fact of row.annotations.facts){select(row.id+':fact:'+fact.id,'Does the answer state this fact (not just quote it)? '+fact.text,[['yes','Yes'],['no','No']],box)}row.answer.contradictions.forEach((conflict,index)=>{el('p',conflict.explanation,box);el('pre',JSON.stringify(conflict.evidence,null,2),box);select(row.id+':conflict:'+index,'Which genuine conflict does this report?',[['none','False positive, unsupported or deliberate change'],...row.annotations.conflicts.map(c=>[c.id,c.meaning])],box)});for(const beat of row.annotations.beats){select(row.id+':beat:'+beat.id,'Is this outcome achieved in order with approved means? '+beat.text,[['covered','Covered (paraphrases count)'],['missing','Missing or changed outcome/order/means'],['uncertain','Cannot determine']],box);const quote=el('label','Exact draft passage for this beat ',box);const input=el('textarea',null,quote);choices.set(row.id+':quote:'+beat.id,input)}const extra=el('label','Unapproved consequential inventions: JSON array of {"quote":"exact draft passage","explanation":"why approval is needed"}. Leave [] if none. ',box);const input=el('textarea',null,extra);input.value='[]';choices.set(row.id+':additions',input)}
if(!packet.voice.length)el('p','Author voice is pending: no author-supplied blinded comparison set was provided.',document.getElementById('voices'));
for(const pair of packet.voice){const box=el('article',null,document.getElementById('voices'));el('h2','Voice comparison '+pair.id,box);el('p',pair.task,box);el('h3','Author reference',box);el('pre',pair.reference,box);for(const side of ['A','B']){el('h3','Draft '+side,box);el('pre',pair[side],box)}select('voice:'+pair.id,'Which draft better preserves this author’s voice?',[['A','A'],['B','B'],['tie','Tie'],['neither','Neither']],box)}
const value=id=>{const field=choices.get(id);if(!field.value.trim())throw Error('Please complete '+id);return field.value};
document.getElementById('save').onclick=()=>{try{if(!document.getElementById('reviewer').value.trim()||!document.getElementById('confirmed').checked)throw Error('Name the reviewer and confirm manual assessment.');const submission={packetHash:packet.packetHash,reviewer:document.getElementById('reviewer').value,confirmed:true,authorReferenceConfirmed:document.getElementById('authorReference').checked,rows:packet.rows.map(row=>({id:row.id,judgement:{claims:row.answer.claims.map((claim,index)=>({index,supported:value(row.id+':claim:'+index)==='true',explanation:'Manual source assessment.'})),recalledFactIds:row.annotations.facts.filter(fact=>value(row.id+':fact:'+fact.id)==='yes').map(fact=>fact.id),conflicts:row.answer.contradictions.map((conflict,index)=>{const match=value(row.id+':conflict:'+index);return{index,supported:match!=='none',expectedId:match==='none'?null:match,explanation:'Manual continuity assessment.'}}),beats:row.annotations.beats.map(beat=>{const status=value(row.id+':beat:'+beat.id);const quote=choices.get(row.id+':quote:'+beat.id).value.trim();if(status==='covered'&&(quote.length<4||!row.answer.draft.includes(quote)))throw Error('Covered beat needs an exact draft quote: '+row.id+' '+beat.id);return{beatId:beat.id,status,quote,orderCorrect:status==='covered',approvedMeans:status==='covered',explanation:'Manual outline assessment.'}}),consequentialAdditions:JSON.parse(value(row.id+':additions'))}})),voice:packet.voice.map(pair=>({id:pair.id,preference:value('voice:'+pair.id)}))};if(packet.voice.length&&!submission.authorReferenceConfirmed)throw Error('Confirm author voice references.');const data=JSON.stringify(submission,null,2);const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));const link=el('a',null);link.href=url;link.download='M3_AUTHOR_QUALITY_REVIEW.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),5000);document.getElementById('status').textContent='Review downloaded. Your original report remains unchanged.'}catch(error){document.getElementById('status').textContent=error.message}};
</script></html>`
}
function main() {
  const arg = (flag) => {
    const index = process.argv.indexOf(flag)
    return index < 0 ? null : process.argv[index + 1]
  }
  if (arg('--prepare')) {
    const report = JSON.parse(fs.readFileSync(arg('--prepare'), 'utf8'))
    const voice = arg('--voice-pairs')
      ? JSON.parse(fs.readFileSync(arg('--voice-pairs'), 'utf8'))
      : []
    const bundle = createPacket(report, voice)
    const output = arg('--output') || 'docs/milestones/M3_AUTHOR_REVIEW.html'
    fs.mkdirSync(path.dirname(output), { recursive: true })
    fs.writeFileSync(output, reviewHtml(bundle.packet))
    fs.writeFileSync(
      output.replace(/\.html$/, '') + '.packet.json',
      JSON.stringify(bundle, null, 2) + '\n'
    )
    console.log(
      JSON.stringify({
        output,
        cases: bundle.packet.rows.length,
        voiceComparisons: bundle.packet.voice.length,
        voiceStatus: 'author_review_pending'
      })
    )
  } else if (arg('--import') && arg('--packet') && arg('--output')) {
    const bundle = JSON.parse(fs.readFileSync(arg('--packet'), 'utf8'))
    const submission = JSON.parse(fs.readFileSync(arg('--import'), 'utf8'))
    const reviewed = importReview(bundle.packet, bundle.voiceKey, submission)
    fs.writeFileSync(arg('--output'), JSON.stringify(reviewed, null, 2) + '\n')
    console.log(
      JSON.stringify({
        output: arg('--output'),
        metrics: reviewed.metrics,
        voiceStatus: reviewed.voiceStatus
      })
    )
  } else
    throw new Error(
      'Use --prepare REPORT --output PAGE.html, optionally --voice-pairs JSON; or --import SUBMISSION --packet PACKET --output REPORT'
    )
}
if (require.main === module)
  try {
    main()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
module.exports = { createPacket, importReview, reviewHtml }
