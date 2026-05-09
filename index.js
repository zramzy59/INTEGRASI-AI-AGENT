require('dotenv').config()

const express = require('express')
const axios = require('axios')
const fs = require('fs')

const app = express()
const PORT = process.env.PORT || 3000
const GEMINI_API_KEY = process.env.GEMINI_API_KEY
const DB_FILE = 'data.json'

if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify([]))
}

function readData() {
    return JSON.parse(fs.readFileSync(DB_FILE))
}

function writeData(data) {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2))
}

function getSummary(data) {
    let totalAmount = 0
    const categoryMap = {}

    data.forEach(item => {
        totalAmount += Number(item.amount)

        if (!categoryMap[item.category]) {
            categoryMap[item.category] = 0
        }

        categoryMap[item.category] += Number(item.amount)
    })

    return {
        total_transaction: data.length,
        total_amount: totalAmount,
        by_category: categoryMap
    }
}

app.use(express.json())

async function analyzeText(description) {
    const prompt = `
Kamu adalah AI pencatat keuangan pribadi yang membantu pengguna mengelola pengeluaran.
Tugas:
Analisa teks pengeluaran dan berikan hasil dalam format JSON berikut:
{
    "category": "kategori",
    "amount": angka,
    "advice": "saran keuangan singkat"
}
Aturan:
- category HARUS salah satu:
  makanan, transport, belanja, hiburan, kesehatan, pendidikan, tagihan, lain-lain
- amount HARUS angka (tanpa simbol)
- Jika tidak ada nominal → amount = 0
- advice HARUS 1 kalimat singkat (maks 15 kata)
Panduan advice:
- Jika amount > 50000 → beri saran mengurangi pengeluaran
- Jika amount antara 10000–50000 → netral / wajar
- Jika amount < 10000 → apresiasi hemat
Contoh:
Input: "makan siang 20000"
Output:
{"category":"makanan","amount":20000,"advice":"Pengeluaran masih wajar, tetap terkontrol."}
Input: "ngopi 80000"
Output:
{"category":"hiburan","amount":80000,"advice":"Cukup besar, pertimbangkan untuk mengurangi."}
Input: "beli permen 2000"
Output:
{"category":"makanan","amount":2000,"advice":"Pengeluaran kecil, sudah cukup hemat."}
Teks:
"${description}"
PENTING:
- Jawab HANYA JSON
- TANPA penjelasan tambahan
- TANPA markdown
`

    try {
        const res = await axios.post(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${GEMINI_API_KEY}`,
            {
                contents: [
                    {
                        parts: [{ text: prompt }]
                    }
                ]
            }
        )

        const text = res.data.candidates[0].content.parts[0].text
        const clean = text.replace(/```json|```/g, '').trim()

        return JSON.parse(clean)
    } catch (error) {
        console.error(error.message)
        return { category: 'error', amount: 0 }
    }
}

app.get('/', (req, res) => {
    res.send('API AI Agent berjalan')
})

app.post('/analyze', async (req, res) => {
    const { description } = req.body

    if (!description) {
        return res.status(400).json({ message: 'description wajib diisi' })
    }

    const result = await analyzeText(description)

    const newData = {
        id: Date.now(),
        date: new Date().toLocaleString(),
        description,
        category: result.category,
        amount: result.amount,
        advice: result.advice
    }

    const data = readData()
    data.push(newData)
    writeData(data)

    res.json({
        status: 'success',
        data: newData
    })
})

app.get('/history', (req, res) => {
    const data = readData()

    res.json({
        total: data.length,
        data
    })
})

app.get('/summary', (req, res) => {
    try {
        const data = readData()
        const summary = getSummary(data)

        res.json({
            status: 'success',
            summary
        })
    } catch (error) {
        res.status(500).json({
            status: 'error',
            message: error.message
        })
    }
})

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`)
})