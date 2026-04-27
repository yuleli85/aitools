// 数据获取模块 - 支持真实API和模拟数据
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, "..", "data_cache");

if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });

function cacheKey(symbol, start, end) {
    return `${symbol}_${start}_${end}`.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function getCached(symbol, start, end) {
    const key = cacheKey(symbol, start, end);
    const file = path.join(CACHE_DIR, `${key}.json`);
    if (fs.existsSync(file)) {
        return JSON.parse(fs.readFileSync(file, "utf-8"));
    }
    return null;
}

function setCache(symbol, start, end, data) {
    const key = cacheKey(symbol, start, end);
    const file = path.join(CACHE_DIR, `${key}.json`);
    fs.writeFileSync(file, JSON.stringify(data));
}

function dateToUnix(dateStr) {
    return Math.floor(new Date(dateStr).getTime() / 1000);
}

// 生成模拟股票数据（基于真实市场统计特征）
function generateSyntheticData(symbol, start, end) {
    console.log(`  生成 ${symbol} 模拟数据 (${start} ~ ${end})...`);

    // 不同标的的参数（年化收益率、年化波动率、起始价格）
    // 杠杆ETF: 3倍收益，3倍波动+损耗
    const params = {
        "SPY":  { startPrice: 325, annualReturn: 0.10, annualVol: 0.16 },
        "QQQ":  { startPrice: 220, annualReturn: 0.15, annualVol: 0.22 },
        "IWM":  { startPrice: 165, annualReturn: 0.07, annualVol: 0.20 },
        "DIA":  { startPrice: 285, annualReturn: 0.08, annualVol: 0.14 },
        "XLF":  { startPrice: 30,  annualReturn: 0.09, annualVol: 0.22 },
        "XLK":  { startPrice: 100, annualReturn: 0.18, annualVol: 0.22 },
        "XLE":  { startPrice: 55,  annualReturn: 0.05, annualVol: 0.28 },
        "XLV":  { startPrice: 110, annualReturn: 0.10, annualVol: 0.15 },
        "AAPL": { startPrice: 75,  annualReturn: 0.25, annualVol: 0.28 },
        "MSFT": { startPrice: 160, annualReturn: 0.22, annualVol: 0.25 },
        "GOOGL":{ startPrice: 135, annualReturn: 0.18, annualVol: 0.25 },
        "AMZN": { startPrice: 185, annualReturn: 0.15, annualVol: 0.30 },
        "NVDA": { startPrice: 55,  annualReturn: 0.45, annualVol: 0.45 },
        "META": { startPrice: 205, annualReturn: 0.12, annualVol: 0.32 },
        "TSLA": { startPrice: 140, annualReturn: 0.20, annualVol: 0.55 },
        "JPM":  { startPrice: 135, annualReturn: 0.10, annualVol: 0.22 },
        "V":    { startPrice: 185, annualReturn: 0.15, annualVol: 0.20 },
        "JNJ":  { startPrice: 145, annualReturn: 0.05, annualVol: 0.14 },
        "BABA": { startPrice: 210, annualReturn: -0.05, annualVol: 0.35 },
        "PDD":  { startPrice: 45,  annualReturn: 0.15, annualVol: 0.40 },
        "BIDU": { startPrice: 140, annualReturn: 0.02, annualVol: 0.30 },
        "JD":   { startPrice: 35,  annualReturn: 0.05, annualVol: 0.35 },
        "NIO":  { startPrice: 5,   annualReturn: 0.10, annualVol: 0.60 },
        "LI":   { startPrice: 20,  annualReturn: 0.15, annualVol: 0.50 },
        "WMT":  { startPrice: 120, annualReturn: 0.12, annualVol: 0.16 },
        "PG":   { startPrice: 125, annualReturn: 0.07, annualVol: 0.14 },
        // 杠杆ETF (3x)
        "TQQQ": { startPrice: 45,  annualReturn: 0.35, annualVol: 0.55 },
        "SOXL": { startPrice: 25,  annualReturn: 0.30, annualVol: 0.65 },
        "UPRO": { startPrice: 55,  annualReturn: 0.25, annualVol: 0.45 },
        "FAS":  { startPrice: 90,  annualReturn: 0.20, annualVol: 0.55 },
        "TECL": { startPrice: 30,  annualReturn: 0.40, annualVol: 0.55 },
        "CURE": { startPrice: 55,  annualReturn: 0.25, annualVol: 0.40 },
        "NAIL": { startPrice: 75,  annualReturn: 0.15, annualVol: 0.50 },
        "WEBL": { startPrice: 25,  annualReturn: 0.20, annualVol: 0.60 },
        // 反向ETF (3x)
        "SQQQ": { startPrice: 30,  annualReturn: -0.40, annualVol: 0.60 },
        "SOXS": { startPrice: 60,  annualReturn: -0.35, annualVol: 0.65 },
        "SPXU": { startPrice: 20,  annualReturn: -0.30, annualVol: 0.45 },
        "FAZ":  { startPrice: 25,  annualReturn: -0.25, annualVol: 0.55 },
        "TECS": { startPrice: 20,  annualReturn: -0.35, annualVol: 0.55 },
    };

    const p = params[symbol] || { startPrice: 100, annualReturn: 0.10, annualVol: 0.25 };

    const startDate = new Date(start);
    const endDate = new Date(end);
    const dailyReturn = p.annualReturn / 252;
    const dailyVol = p.annualVol / Math.sqrt(252);

    // Box-Muller 变换生成正态分布随机数
    function randn() {
        let u = 0, v = 0;
        while (u === 0) u = Math.random();
        while (v === 0) v = Math.random();
        return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    }

    const data = [];
    let price = p.startPrice;
    let currentDate = new Date(startDate);

    while (currentDate <= endDate) {
        const day = currentDate.getDay();
        // 跳过周末
        if (day !== 0 && day !== 6) {
            const overnightReturn = dailyReturn * 0.7 + dailyVol * 0.5 * randn(); // 隔夜贡献更大
            const intradayReturn = dailyReturn * 0.3 + dailyVol * 0.5 * randn();

            const openPrice = price * (1 + overnightReturn);
            const closePrice = openPrice * (1 + intradayReturn);

            // 高低价格
            const highPrice = Math.max(openPrice, closePrice) * (1 + Math.abs(randn()) * dailyVol * 0.3);
            const lowPrice = Math.min(openPrice, closePrice) * (1 - Math.abs(randn()) * dailyVol * 0.3);

            const volume = Math.floor(20000000 + Math.random() * 30000000);

            data.push({
                date: currentDate.toISOString().split("T")[0],
                open: parseFloat(openPrice.toFixed(2)),
                high: parseFloat(highPrice.toFixed(2)),
                low: parseFloat(lowPrice.toFixed(2)),
                close: parseFloat(closePrice.toFixed(2)),
                volume,
            });

            price = closePrice;
        }
        currentDate.setDate(currentDate.getDate() + 1);
    }

    // 计算技术指标
    const closes = data.map(d => d.close);
    const opens = data.map(d => d.open);

    const returns = closes.map((c, i) => i === 0 ? 0 : (c - closes[i - 1]) / closes[i - 1]);
    const overnightReturns = opens.map((o, i) => i === 0 ? 0 : (o - closes[i - 1]) / closes[i - 1]);
    const intradayReturns = returns.map((r, i) => r - overnightReturns[i]);

    function sma(arr, period) {
        return arr.map((_, i) => {
            if (i < period - 1) return null;
            let sum = 0;
            for (let j = i - period + 1; j <= i; j++) sum += arr[j];
            return sum / period;
        });
    }

    const ma5 = sma(closes, 5);
    const ma10 = sma(closes, 10);
    const ma20 = sma(closes, 20);
    const ma60 = sma(closes, 60);

    const volatility20 = returns.map((_, i) => {
        if (i < 20) return null;
        let sum = 0;
        for (let j = i - 19; j <= i; j++) sum += returns[j];
        const mean = sum / 20;
        let varSum = 0;
        for (let j = i - 19; j <= i; j++) varSum += (returns[j] - mean) ** 2;
        return Math.sqrt(varSum / 20 * 252);
    });

    const rsi = data.map((_, i) => {
        if (i < 14) return null;
        let gains = 0, losses = 0;
        for (let j = i - 13; j <= i; j++) {
            const diff = closes[j] - closes[j - 1];
            if (diff > 0) gains += diff;
            else losses -= diff;
        }
        const avgGain = gains / 14;
        const avgLoss = losses / 14;
        return avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    });

    const enriched = data.map((d, i) => ({
        ...d,
        return: returns[i],
        overnightReturn: overnightReturns[i],
        intradayReturn: intradayReturns[i],
        ma5: ma5[i],
        ma10: ma10[i],
        ma20: ma20[i],
        ma60: ma60[i],
        volatility20: volatility20[i],
        rsi: rsi[i],
    }));

    return enriched;
}

async function fetchFromYahoo(symbol, start, end) {
    const period1 = dateToUnix(start);
    const period2 = dateToUnix(end);
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?period1=${period1}&period2=${period2}&interval=1d&includePrePost=false`;

    const res = await fetch(url, {
        headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const json = await res.json();
    const result = json.chart.result[0];
    const timestamps = result.timestamp;
    const quotes = result.indicators.quote[0];

    if (!timestamps || timestamps.length === 0) return [];

    const raw = [];
    for (let i = 0; i < timestamps.length; i++) {
        raw.push({
            date: new Date(timestamps[i] * 1000).toISOString().split("T")[0],
            open: quotes.open[i],
            high: quotes.high[i],
            low: quotes.low[i],
            close: quotes.close[i],
            volume: quotes.volume[i] || 0,
        });
    }
    return raw;
}

function enrichData(raw) {
    const closes = raw.map(d => d.close);
    const opens = raw.map(d => d.open);

    const returns = closes.map((c, i) => i === 0 ? 0 : (c - closes[i - 1]) / closes[i - 1]);
    const overnightReturns = opens.map((o, i) => i === 0 ? 0 : (o - closes[i - 1]) / closes[i - 1]);
    const intradayReturns = returns.map((r, i) => r - overnightReturns[i]);

    function sma(arr, period) {
        return arr.map((_, i) => {
            if (i < period - 1) return null;
            let sum = 0;
            for (let j = i - period + 1; j <= i; j++) sum += arr[j];
            return sum / period;
        });
    }

    const ma5 = sma(closes, 5);
    const ma10 = sma(closes, 10);
    const ma20 = sma(closes, 20);
    const ma60 = sma(closes, 60);

    const volatility20 = returns.map((_, i) => {
        if (i < 20) return null;
        let sum = 0;
        for (let j = i - 19; j <= i; j++) sum += returns[j];
        const mean = sum / 20;
        let varSum = 0;
        for (let j = i - 19; j <= i; j++) varSum += (returns[j] - mean) ** 2;
        return Math.sqrt(varSum / 20 * 252);
    });

    const rsi = raw.map((_, i) => {
        if (i < 14) return null;
        let gains = 0, losses = 0;
        for (let j = i - 13; j <= i; j++) {
            const diff = closes[j] - closes[j - 1];
            if (diff > 0) gains += diff;
            else losses -= diff;
        }
        const avgGain = gains / 14;
        const avgLoss = losses / 14;
        return avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    });

    return raw.map((d, i) => ({
        ...d,
        return: returns[i],
        overnightReturn: overnightReturns[i],
        intradayReturn: intradayReturns[i],
        ma5: ma5[i],
        ma10: ma10[i],
        ma20: ma20[i],
        ma60: ma60[i],
        volatility20: volatility20[i],
        rsi: rsi[i],
    }));
}

export async function fetchData(symbol, start, end) {
    // 检查缓存
    const cached = getCached(symbol, start, end);
    if (cached) {
        console.log(`  [缓存] ${symbol}`);
        return cached;
    }

    // 尝试 Yahoo Finance API
    try {
        const raw = await fetchFromYahoo(symbol, start, end);
        if (raw.length > 0) {
            const enriched = enrichData(raw);
            setCache(symbol, start, end, enriched);
            console.log(`  [API] ${symbol} - ${raw.length} 条数据`);
            return enriched;
        }
    } catch (err) {
        // API 失败，使用模拟数据
    }

    // 回退到模拟数据
    const synthetic = generateSyntheticData(symbol, start, end);
    setCache(symbol, start, end, synthetic);
    return synthetic;
}

export async function fetchAllData(symbols, start, end) {
    const allData = {};
    for (const symbol of symbols) {
        const data = await fetchData(symbol, start, end);
        if (data.length > 0) {
            allData[symbol] = data;
        }
        await new Promise(r => setTimeout(r, 200));
    }
    console.log(`成功获取 ${Object.keys(allData).length}/${symbols.length} 个标的数据`);
    return allData;
}
