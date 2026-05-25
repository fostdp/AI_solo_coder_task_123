const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;

const SCORES_FILE = path.join(__dirname, 'scores.json');

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

function readScores() {
    try {
        if (fs.existsSync(SCORES_FILE)) {
            const data = fs.readFileSync(SCORES_FILE, 'utf8');
            return JSON.parse(data);
        }
    } catch (error) {
        console.error('Error reading scores:', error);
    }
    return [];
}

function writeScores(scores) {
    try {
        fs.writeFileSync(SCORES_FILE, JSON.stringify(scores, null, 2));
    } catch (error) {
        console.error('Error writing scores:', error);
    }
}

app.get('/api/scores', (req, res) => {
    try {
        const scores = readScores();
        scores.sort((a, b) => b.score - a.score);
        res.json(scores.slice(0, 10));
    } catch (error) {
        console.error('Error getting scores:', error);
        res.status(500).json({ error: 'Failed to get scores' });
    }
});

app.post('/api/scores', (req, res) => {
    try {
        const { name, score } = req.body;
        
        if (typeof score !== 'number' || score < 0) {
            return res.status(400).json({ error: 'Invalid score' });
        }
        
        const scores = readScores();
        
        const newScore = {
            id: Date.now().toString(),
            name: name || '匿名玩家',
            score: score,
            createdAt: new Date().toISOString()
        };
        
        scores.push(newScore);
        scores.sort((a, b) => b.score - a.score);
        const topScores = scores.slice(0, 100);
        
        writeScores(topScores);
        
        res.status(201).json(newScore);
    } catch (error) {
        console.error('Error saving score:', error);
        res.status(500).json({ error: 'Failed to save score' });
    }
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
    console.log(`\n========================================`);
    console.log(`  节奏光点游戏服务器已启动!`);
    console.log(`========================================`);
    console.log(`  本地访问地址: http://localhost:${PORT}`);
    console.log(`  API端点:`);
    console.log(`    - GET  /api/scores    获取排行榜`);
    console.log(`    - POST /api/scores    提交分数`);
    console.log(`========================================\n`);
});
