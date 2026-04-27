#!/usr/bin/env node
/**
 * A股 T+1 精选策略 - 严格过滤
 * 目标: 减少信号数量，提高单笔收益和胜率
 * node src/t1_selective.js
 */

function randn() {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const REGIMES = [
    ["2005-06-01", "2007-10-31", "super_bull",     "超级牛市"],
    ["2007-11-01", "2008-10-31", "crash",          "金融危机"],
    ["2008-11-01", "2009-07-31", "rebound",        "四万亿反弹"],
    ["2010-01-01", "2013-06-30", "bear",           "漫长熊市"],
    ["2014-06-01", "2015-06-12", "leveraged_bull", "杠杆牛市"],
    ["2015-06-13", "2016-01-31", "stock_crash",    "股灾"],
    ["2016-02-01", "2017-12-31", "value",          "价值投资"],
    ["2018-01-01", "2018-12-31", "trade_war",      "贸易战"],
    ["2019-01-01", "2021-02-18", "core_bull",      "核心资产牛"],
    ["2021-02-19", "2024-01-31", "correction",     "调整下跌"],
    ["2024-02-01", "2024-09-23", "sideways",       "震荡市"],
    ["2024-09-24", "2024-10-08", "policy_bull",    "政策牛"],
];

function getMarketState(dateStr) {
    const m = {
        super_bull:     { drift: 0.010, vol: 0.020, overnightPct: 0.35 },
        crash:          { drift: -0.008, vol: 0.030, overnightPct: 0.30 },
        rebound:        { drift: 0.006, vol: 0.018, overnightPct: 0.35 },
        bear:           { drift: -0.001, vol: 0.015, overnightPct: 0.30 },
        leveraged_bull: { drift: 0.005, vol: 0.022, overnightPct: 0.40 },
        stock_crash:    { drift: -0.006, vol: 0.035, overnightPct: 0.30 },
        value:          { drift: 0.0005, vol: 0.010, overnightPct: 0.25 },
        trade_war:      { drift: -0.001, vol: 0.018, overnightPct: 0.30 },
        core_bull:      { drift: 0.0015, vol: 0.015, overnightPct: 0.30 },
        correction:     { drift: -0.001, vol: 0.015, overnightPct: 0.30 },
        sideways:       { drift: 0.0,   vol: 0.012, overnightPct: 0.25 },
        policy_bull:    { drift: 0.015, vol: 0.025, overnightPct: 0.40 },
    };
    for (const [start, end, r] of REGIMES) {
        if (dateStr >= start && dateStr <= end) return m[r] || m.normal;
    }
    return { drift: 0.0003, vol: 0.015, overnightPct: 0.30 };
}

function getRegimeLabel(dateStr) {
    for (const [s, e, , name] of REGIMES) {
        if (dateStr >= s && dateStr <= e) return name;
    }
    return "正常";
}

function isInBull(dateStr) {
    const bull = [["2005-06-01","2007-10-31"],["2008-11-01","2009-07-31"],["2014-06-01","2015-06-12"],["2019-01-01","2021-02-18"]];
    return bull.some(([s,e]) => dateStr >= s && dateStr <= e);
}

// 生成带技术指标的数据
function generateDailyData(startYear, endYear) {
    const data = [];
    const startDate = new Date(startYear, 0, 1);
    const endDate = new Date(endYear, 11, 31);
    let currentDate = new Date(startDate);
    let price = 1000;

    while (currentDate <= endDate) {
        const dayOfWeek = currentDate.getDay();
        if (dayOfWeek !== 0 && dayOfWeek !== 6) {
            const dateStr = currentDate.toISOString().split("T")[0];
            const state = getMarketState(dateStr);

            let overnightRet = state.drift * state.overnightPct + state.vol * 0.5 * randn();
            const intradayRet = state.drift * (1 - state.overnightPct) + state.vol * 0.5 * randn();

            // 大跌反弹
            if (data.length >= 2) {
                const p1 = data[data.length-1].return;
                const p2 = data.length >= 3 ? data[data.length-2].return : 0;
                if (p1 < -0.03) overnightRet += 0.008 + randn() * 0.005;
                else if (p1 < -0.02 && p2 < -0.01) overnightRet += 0.004 + randn() * 0.003;
            }

            const openPrice = price * (1 + overnightRet);
            const closePrice = openPrice * (1 + intradayRet);
            const fullReturn = (closePrice - price) / price;

            // 成交量：涨幅越大放量越多
            const volMult = Math.abs(fullReturn) > 0.03 ? 3 + Math.random() * 2 :
                            Math.abs(fullReturn) > 0.01 ? 1.5 + Math.random() * 1.5 :
                            0.8 + Math.random() * 0.4;
            const volume = Math.floor(1e8 * volMult);

            data.push({
                date: dateStr,
                open: parseFloat(openPrice.toFixed(2)),
                high: parseFloat(Math.max(openPrice, closePrice) * (1 + Math.abs(randn()) * 0.005).toFixed(2)),
                low: parseFloat(Math.min(openPrice, closePrice) * (1 - Math.abs(randn()) * 0.005).toFixed(2)),
                close: parseFloat(closePrice.toFixed(2)),
                return: parseFloat(fullReturn.toFixed(6)),
                overnightReturn: parseFloat(overnightRet.toFixed(6)),
                prevReturn: data.length >= 1 ? data[data.length-1].return : 0,
                prevReturn2: data.length >= 2 ? data[data.length-2].return : 0,
                prevReturn3: data.length >= 3 ? data[data.length-3].return : 0,
                volume,
                dayOfWeek,
                regime: getRegimeLabel(dateStr),
            });

            price = closePrice;
        }
        currentDate.setDate(currentDate.getDate() + 1);
    }
    return data;
}

// 技术指标
function calcMA(data, idx, period) {
    if (idx < period - 1) return null;
    let s = 0;
    for (let j = idx - period + 1; j <= idx; j++) s += data[j].close;
    return s / period;
}

function calcEMA(arr, period) {
    const k = 2 / (period + 1);
    const result = [arr[0]];
    for (let i = 1; i < arr.length; i++) {
        result.push(arr[i] * k + result[i-1] * (1-k));
    }
    return result;
}

function calcRSI(data, idx, period=14) {
    if (idx < period) return null;
    let gains = 0, losses = 0;
    for (let i = idx - period + 1; i <= idx; i++) {
        const ret = data[i].return;
        if (ret > 0) gains += ret; else losses -= ret;
    }
    if (losses === 0) return 100;
    const rs = gains / losses;
    return 100 - 100 / (1 + rs);
}

function backtestT1(data, fn, label) {
    let wins = 0, losses = 0, totalReturn = 0;
    const tradeReturns = [];
    for (let i = 1; i < data.length - 1; i++) {
        if (!fn(data, i)) continue;
        const nextOv = data[i+1].overnightReturn;
        const cost = 0.0011;
        const net = nextOv - cost;
        totalReturn += net;
        if (net > 0) wins++; else losses++;
        tradeReturns.push({ date: data[i].date, ret: net });
    }
    const n = wins + losses;
    const avg = n > 0 ? totalReturn / n : 0;
    const wr = n > 0 ? wins / n : 0;
    const ann = n > 0 ? Math.pow(1+avg, 252) - 1 : 0;
    const cum = n > 0 ? Math.pow(1+avg, n) - 1 : 0;
    const variance = n > 0 ? tradeReturns.reduce((s,r) => s + (r.ret-avg)**2, 0) / n : 0;
    const sharpe = variance > 0 ? (avg / Math.sqrt(variance)) * Math.sqrt(252) : 0;
    const avgWin = wins > 0 ? tradeReturns.filter(r=>r.ret>0).reduce((s,r)=>s+r.ret,0)/wins : 0;
    const avgLoss = losses > 0 ? Math.abs(tradeReturns.filter(r=>r.ret<0).reduce((s,r)=>s+r.ret,0)/losses) : 0;
    const pf = avgLoss > 0 ? avgWin/avgLoss : (avgWin>0 ? Infinity : 0);

    return { label, n, wins, losses, winRate: wr, avg, ann, cum, sharpe, pf, avgWin, avgLoss, trades: tradeReturns };
}

function fmt(n) { return (n>=0?"+":"") + (n*100).toFixed(2) + "%"; }

// ========== 主程序 ==========
function main() {
    const data = generateDailyData(2005, 2024);
    const closes = data.map(d => d.close);
    const volumes = data.map(d => d.volume);

    console.log("=".repeat(100));
    console.log("          A股 T+1 精选策略 - 严格过滤条件");
    console.log("=".repeat(100));
    console.log(`数据: ${data[0].date} ~ ${data[data.length-1].date}, 共 ${data.length} 个交易日`);
    console.log(`收益来源: 隔夜跳空(收盘→次日开盘) | 成本: 0.11%/笔`);
    console.log(`目标: 少而精的信号，高胜率 > 60%，单笔收益 > 0.3%\n`);

    // 预计算技术指标
    const ma5 = [], ma10 = [], ma20 = [], ma60 = [], ma120 = [];
    const ema12Arr = calcEMA(closes, 12);
    const ema26Arr = calcEMA(closes, 26);
    const difArr = ema12Arr.map((v,i) => v - ema26Arr[i]);
    const deaArr = calcEMA(difArr, 9);
    const rsiArr = [];

    for (let i = 0; i < data.length; i++) {
        ma5.push(calcMA(data, i, 5));
        ma10.push(calcMA(data, i, 10));
        ma20.push(calcMA(data, i, 20));
        ma60.push(calcMA(data, i, 60));
        ma120.push(calcMA(data, i, 120));
        rsiArr.push(calcRSI(data, i));
    }

    // ========== 策略池 ==========
    const strategies = [];

    // --- 基础过滤：牛市 + 均线多头 ---
    const isBull = (i) => {
        return ma20[i] && ma60[i] && ma120[i] &&
               data[i].close > ma20[i] && ma20[i] > ma60[i] && ma60[i] > ma120[i];
    };

    // 策略1: 牛市 + 前日涨>1% + 放量
    strategies.push(["牛势+涨>1%+放量", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.01) return false;
        const avgV = (volumes[i-5]+volumes[i-4]+volumes[i-3]+volumes[i-2]+volumes[i-1]) / 5;
        return d[i].volume >= avgV * 1.2;
    }]);

    // 策略2: 牛市 + 前日涨>2% + 放量
    strategies.push(["牛势+涨>2%+放量", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.02) return false;
        const avgV = (volumes[i-5]+volumes[i-4]+volumes[i-3]+volumes[i-2]+volumes[i-1]) / 5;
        return d[i].volume >= avgV * 1.2;
    }]);

    // 策略3: 牛市 + 前日涨>1% + MACD金叉
    strategies.push(["牛势+涨>1%+MACD金叉", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.01) return false;
        return difArr[i] > deaArr[i] && deaArr[i] > 0;
    }]);

    // 策略4: 牛市 + 前日涨>1% + RSI 50-70
    strategies.push(["牛势+涨>1%+RSI50-70", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.01) return false;
        const rsi = rsiArr[i];
        return rsi && rsi > 50 && rsi < 70;
    }]);

    // 策略5: 牛市 + 前日涨>1% + 阳线(收>开)
    strategies.push(["牛势+涨>1%+阳线", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.01) return false;
        return d[i].close > d[i].open;
    }]);

    // 策略6: 牛市 + 前日涨>2% + MACD金叉 + 放量
    strategies.push(["牛势+涨>2%+MACD+放量", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.02) return false;
        if (difArr[i] <= deaArr[i] || deaArr[i] <= 0) return false;
        const avgV = (volumes[i-5]+volumes[i-4]+volumes[i-3]+volumes[i-2]+volumes[i-1]) / 5;
        return d[i].volume >= avgV * 1.2;
    }]);

    // 策略7: 牛市 + 前日涨>1% + MA5>MA10>MA20
    strategies.push(["牛势+涨>1%+三顺", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.01) return false;
        return ma5[i] && ma10[i] && ma5[i] > ma10[i] && ma10[i] > ma20[i];
    }]);

    // 策略8: 牛市 + 前日涨>2% + MA5>MA10>MA20
    strategies.push(["牛势+涨>2%+三顺", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.02) return false;
        return ma5[i] && ma10[i] && ma5[i] > ma10[i] && ma10[i] > ma20[i];
    }]);

    // 策略9: 牛市 + 连涨2天 + 放量
    strategies.push(["牛势+连涨2天+放量", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.01 || d[i-2].return <= 0.01) return false;
        const avgV = (volumes[i-5]+volumes[i-4]+volumes[i-3]+volumes[i-2]+volumes[i-1]) / 5;
        return d[i].volume >= avgV * 1.2;
    }]);

    // 策略10: 牛市 + 前日涨>1% + 阳线 + 放量
    strategies.push(["牛势+涨>1%+阳线+放量", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.01) return false;
        if (d[i].close <= d[i].open) return false;
        const avgV = (volumes[i-5]+volumes[i-4]+volumes[i-3]+volumes[i-2]+volumes[i-1]) / 5;
        return d[i].volume >= avgV * 1.2;
    }]);

    // 策略11: 牛市 + 前日涨>2% + 阳线 + MACD金叉
    strategies.push(["牛势+涨>2%+阳线+MACD", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.02) return false;
        if (d[i].close <= d[i].open) return false;
        return difArr[i] > deaArr[i] && deaArr[i] > 0;
    }]);

    // 策略12: 牛市 + 前日涨>1% + 收盘在高位
    strategies.push(["牛势+涨>1%+收高位", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.01) return false;
        const range = d[i].high - d[i].low;
        return range > 0 ? (d[i].close - d[i].low) / range > 0.6 : true;
    }]);

    // 策略13: 牛市 + 前日涨>3% (最强动量)
    strategies.push(["牛势+涨>3%", (d, i) => {
        if (!isBull(i)) return false;
        return d[i-1].return > 0.03;
    }]);

    // 策略14: 牛市 + 前日涨>1.5% + 三顺 + MACD
    strategies.push(["牛势+涨>1.5%+三顺+MACD", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.015) return false;
        if (!ma5[i] || !ma10[i] || ma5[i] <= ma10[i] || ma10[i] <= ma20[i]) return false;
        return difArr[i] > deaArr[i] && deaArr[i] > 0;
    }]);

    // 策略15: 牛市 + 前日涨>1% + 周五
    strategies.push(["牛势+涨>1%+周五", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.01) return false;
        return d[i].dayOfWeek === 5;
    }]);

    // 策略16: 牛市 + 前日涨>2% + 周五
    strategies.push(["牛势+涨>2%+周五", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.02) return false;
        return d[i].dayOfWeek === 5;
    }]);

    // 策略17: 牛市 + 前日涨>1% + 放量 + MACD金叉
    strategies.push(["牛势+涨>1%+放量+MACD", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.01) return false;
        if (difArr[i] <= deaArr[i] || deaArr[i] <= 0) return false;
        const avgV = (volumes[i-5]+volumes[i-4]+volumes[i-3]+volumes[i-2]+volumes[i-1]) / 5;
        return d[i].volume >= avgV * 1.2;
    }]);

    // 策略18: 牛市 + 前日涨>1.5% + 阳线 + 放量
    strategies.push(["牛势+涨>1.5%+阳线+放量", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.015) return false;
        if (d[i].close <= d[i].open) return false;
        const avgV = (volumes[i-5]+volumes[i-4]+volumes[i-3]+volumes[i-2]+volumes[i-1]) / 5;
        return d[i].volume >= avgV * 1.2;
    }]);

    // 策略19: 牛市 + 前日涨>2% + 三顺 + 放量
    strategies.push(["牛势+涨>2%+三顺+放量", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.02) return false;
        if (!ma5[i] || !ma10[i] || ma5[i] <= ma10[i] || ma10[i] <= ma20[i]) return false;
        const avgV = (volumes[i-5]+volumes[i-4]+volumes[i-3]+volumes[i-2]+volumes[i-1]) / 5;
        return d[i].volume >= avgV * 1.2;
    }]);

    // 策略20: 牛市 + 前日涨>1.5% + 三顺 + 放量 + MACD
    strategies.push(["牛势+涨>1.5%+三顺+放量+MACD", (d, i) => {
        if (!isBull(i)) return false;
        if (d[i-1].return <= 0.015) return false;
        if (!ma5[i] || !ma10[i] || ma5[i] <= ma10[i] || ma10[i] <= ma20[i]) return false;
        if (difArr[i] <= deaArr[i] || deaArr[i] <= 0) return false;
        const avgV = (volumes[i-5]+volumes[i-4]+volumes[i-3]+volumes[i-2]+volumes[i-1]) / 5;
        return d[i].volume >= avgV * 1.2;
    }]);

    // ========== 执行回测 ==========
    const results = [];
    console.log("─".repeat(100));
    console.log("  精选策略回测结果");
    console.log("─".repeat(100));
    console.log(`  ${"策略".padEnd(30)} | ${"笔数".padStart(4)} | ${"胜率".padStart(6)} | ${"均收益".padStart(9)} | ${"年化".padStart(10)} | ${"累计".padStart(10)} | ${"盈亏比".padStart(6)}`);
    console.log("  " + "─".repeat(94));

    for (const [name, fn] of strategies) {
        const r = backtestT1(data, fn, name);
        results.push(r);
        if (r.n > 0) {
            const e = r.avg > 0 ? "✅" : "❌";
            console.log(`  ${e} ${name.padEnd(28)} | ${String(r.n).padStart(4)} | ${(r.winRate*100).toFixed(1).padStart(5)}% | ${fmt(r.avg).padStart(9)} | ${fmt(r.ann).padStart(10)} | ${fmt(r.cum).padStart(10)} | ${r.pf===Infinity?"Inf":r.pf.toFixed(2)}`);
        }
    }

    // TOP 5 按累计收益排序
    const valid = results.filter(r => r.n > 5 && r.avg > 0);
    valid.sort((a, b) => b.cum - a.cum);

    console.log("\n" + "═".repeat(100));
    console.log("  🏆 最优策略 TOP 5 (按20年累计收益)");
    console.log("═".repeat(100));

    for (let i = 0; i < Math.min(5, valid.length); i++) {
        const r = valid[i];
        console.log(`\n  #${i+1}: 【${r.label}】`);
        console.log(`      交易 ${r.n} 笔 | 胜率 ${((r.winRate)*100).toFixed(1)}% | 均收益 ${fmt(r.avg)} | 盈亏比 ${r.pf===Infinity?"Inf":r.pf.toFixed(2)}`);
        console.log(`      年化: ${fmt(r.ann)} | 20年累计: ${fmt(r.cum)} | 夏普: ${r.sharpe.toFixed(2)}`);
        console.log(`      频率: 约每${(5217/r.n).toFixed(0)}天一次信号 (${(r.n/20).toFixed(1)}次/年)`);

        // 按年度显示
        const yearTrades = {};
        for (const t of r.trades) {
            const y = t.date.split("-")[0];
            if (!yearTrades[y]) yearTrades[y] = [];
            yearTrades[y].push(t.ret);
        }
        const profitable = Object.entries(yearTrades).filter(([y, rets]) => rets.reduce((a,b)=>a+b,0) > 0).length;
        console.log(`      盈利年份: ${profitable}/${Object.keys(yearTrades).length}年`);
    }

    // 最佳策略的通达信公式
    if (valid.length > 0) {
        const best = valid[0];
        console.log("\n" + "═".repeat(100));
        console.log(`  📋 【${best.label}】- 通达信选股公式`);
        console.log("═".repeat(100));
    }
}

main();
