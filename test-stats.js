import { recordDailyStats, getWritingStats, incrementSessionCount } from '../src/main/writingStatsStore.js'

async function run() {
    const projectId = 'D:\\New one\\Marrow Of Kings'
    console.log('Testing stats for', projectId)
    
    let stats = await getWritingStats(projectId)
    console.log('Initial stats:', JSON.stringify(stats, null, 2))
    
    await recordDailyStats(projectId, 10, 5, 'file-123', 'Chapter 1')
    console.log('Recorded 10 words.')
    
    stats = await getWritingStats(projectId)
    console.log('Stats after recording:', JSON.stringify(stats, null, 2))
    
    await incrementSessionCount(projectId)
    console.log('Incremented session.')
    
    stats = await getWritingStats(projectId)
    console.log('Stats after session:', JSON.stringify(stats, null, 2))
}

run().catch(console.error)
