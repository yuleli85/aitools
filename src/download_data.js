/**
 * 从腾讯财经API下载A股真实日线数据（前复权）
 * 用法: node src/download_data.js
 * 输出: data/stocks.json
 */
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'fs';
import https from 'https';

// 119只主流A股 [代码, 名称, 市场: sh=沪市, sz=深市]
const STOCKS = [
    ["600519","贵州茅台","sh"],["000858","五粮液","sz"],["601318","中国平安","sh"],["000333","美的集团","sz"],["600276","恒瑞医药","sh"],
    ["002714","牧原股份","sz"],["601012","隆基绿能","sh"],["000661","长春高新","sz"],["600036","招商银行","sh"],["000001","平安银行","sz"],
    ["002415","海康威视","sz"],["002475","立讯精密","sz"],["601888","中国中免","sh"],["300750","宁德时代","sz"],["600030","中信证券","sh"],
    ["601166","兴业银行","sh"],["600900","长江电力","sh"],["000568","泸州老窖","sz"],["000725","京东方A","sz"],["600809","山西汾酒","sh"],
    ["002304","洋河股份","sz"],["601088","中国神华","sh"],["600585","海螺水泥","sh"],["000651","格力电器","sz"],["601668","中国建筑","sh"],
    ["002352","顺丰控股","sz"],["000776","广发证券","sz"],["600048","保利发展","sh"],["600309","万华化学","sh"],["002594","比亚迪","sz"],
    ["601288","农业银行","sh"],["601398","工商银行","sh"],["600887","伊利股份","sh"],["000425","徐工机械","sz"],["600690","海尔智家","sh"],
    ["600104","上汽集团","sh"],["600196","复星医药","sh"],["002001","新和成","sz"],["002142","宁波银行","sz"],["601601","中国太保","sh"],
    ["601390","中国中铁","sh"],["601669","中国电建","sh"],["601800","中国交建","sh"],["601688","华泰证券","sh"],["601211","国泰君安","sh"],
    ["000895","双汇发展","sz"],["600547","山东黄金","sh"],["601127","赛力斯","sh"],["000100","TCL科技","sz"],["002230","科大讯飞","sz"],
    ["300059","东方财富","sz"],["000002","万科A","sz"],["600050","中国联通","sh"],["002555","三七互娱","sz"],["600111","北方稀土","sh"],
    ["002074","国轩高科","sz"],["600089","特变电工","sh"],["601006","大秦铁路","sh"],["600016","民生银行","sh"],["600028","中国石化","sh"],
    ["601857","中国石油","sh"],["600000","浦发银行","sh"],["601988","中国银行","sh"],["601229","上海银行","sh"],["601998","中信银行","sh"],
    ["600015","华夏银行","sh"],["601169","北京银行","sh"],["600031","三一重工","sh"],["600515","海南机场","sh"],["002050","三花智控","sz"],
    ["002460","赣锋锂业","sz"],["002049","紫光国微","sz"],["600588","用友网络","sh"],["002252","上海莱士","sz"],["300015","爱尔眼科","sz"],
    ["300347","泰格医药","sz"],["002841","视源股份","sz"],["002938","鹏鼎控股","sz"],["300408","三环集团","sz"],["002493","荣盛石化","sz"],
    ["600096","云天化","sh"],["600219","南山铝业","sh"],["000938","紫光股份","sz"],["600745","闻泰科技","sh"],["002371","北方华创","sz"],
    ["002129","TCL中环","sz"],["002008","大族激光","sz"],["600522","中天科技","sh"],["002179","中航光电","sz"],["002603","以岭药业","sz"],
    ["002673","西部证券","sz"],["601878","浙商证券","sh"],["002812","恩捷股份","sz"],["002709","天赐材料","sz"],["300073","当升科技","sz"],
    ["300274","阳光电源","sz"],["002465","海格通信","sz"],["600415","小商品城","sh"],["601816","京沪高铁","sh"],["001965","招商公路","sz"],
    ["600018","上港集团","sh"],["601021","春秋航空","sh"],["603885","吉祥航空","sh"],["600489","中金黄金","sh"],["600837","海通证券","sh"],
    ["000768","中航西飞","sz"],["002007","华兰生物","sz"],["002130","沃尔核材","sz"],["600703","三安光电","sh"],["600362","江西铜业","sh"],
    ["600256","广汇能源","sh"],["000729","燕京啤酒","sz"],["600597","光明乳业","sh"],["600188","兖矿能源","sh"],
    ["600426","华鲁恒升","sh"],["601919","中远海控","sh"],["600026","中远海能","sh"],["000157","中联重科","sz"],["600383","金地集团","sh"],
];

function fetchJson(url) {
    return new Promise((resolve, reject) => {
        https.get(url, { timeout: 30000, headers: { 'Referer': 'https://finance.qq.com' } }, res => {
            let data = '';
            res.on('data', c => data += c);
            res.on('end', () => {
                try { resolve(JSON.parse(data)); } catch(e) { reject(e); }
            });
        }).on('error', reject);
    });
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function fetchJsonWithRetry(url, maxRetries = 3) {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            return await fetchJson(url);
        } catch (e) {
            if (attempt < maxRetries - 1) {
                const wait = (attempt + 1) * 3000;
                console.log(`    retry ${attempt+1}/${maxRetries} after ${wait/1000}s`);
                await sleep(wait);
            } else {
                throw e;
            }
        }
    }
}

async function downloadStock(code, name, market, startYear = 2005, endYear = 2025) {
    // 腾讯API: 分年下载，每年一个请求
    const allBars = [];

    for (let year = startYear; year <= endYear; year++) {
        // 使用后复权(hfq)价格，保证所有价格为正
        const url = `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${market}${code},day,${year}-01-01,${year}-12-31,500,hfq`;
        const json = await fetchJson(url);

        if (!json.data || !json.data[`${market}${code}`]) continue;
        const stockData = json.data[`${market}${code}`];
        const dayData = stockData.hfqday || stockData.qfqday || stockData.day;
        if (!dayData || dayData.length === 0) continue;

        dayData.forEach(row => {
            // [date, open, close, high, low, volume]
            if (!row || row.length < 5) return;
            allBars.push({
                date: row[0],
                open: +row[1],
                close: +row[2],
                high: +row[3],
                low: +row[4],
                volume: row[5] ? +row[5] : 0,
            });
        });

        await sleep(200);
    }

    if (allBars.length === 0) return null;

    // 去重
    const seen = new Set();
    const bars = allBars.filter(b => {
        if (seen.has(b.date)) return false;
        seen.add(b.date);
        return true;
    }).sort((a, b) => a.date.localeCompare(b.date));

    // 计算overnightReturn: (次日开盘 - 今日收盘) / 今日收盘
    for (let i = 0; i < bars.length - 1; i++) {
        bars[i].overnightReturn = +((bars[i + 1].open - bars[i].close) / bars[i].close).toFixed(6);
    }
    bars[bars.length - 1].overnightReturn = 0;

    // 计算涨跌幅
    for (let i = 0; i < bars.length; i++) {
        if (i === 0) {
            bars[i].pctChange = 0;
        } else {
            bars[i].pctChange = +((bars[i].close - bars[i-1].close) / bars[i-1].close * 100).toFixed(2);
        }
    }

    return {
        code, name,
        bars,
        startDate: bars[0].date,
        endDate: bars[bars.length - 1].date,
        totalBars: bars.length,
    };
}

async function main() {
    console.log(`开始下载 ${STOCKS.length} 只A股日线数据（腾讯财经）...`);
    console.log('数据来源: 腾讯财经 (前复权)\n');

    // Load existing data
    let existingStocks = {};
    try {
        const existing = JSON.parse(readFileSync('data/stocks.json', 'utf8'));
        existing.stocks.forEach(s => { existingStocks[s.code] = s; });
        console.log(`已有 ${Object.keys(existingStocks).length} 只股票，将跳过`);
    } catch(e) {}

    const results = Object.values(existingStocks);
    let success = 0, fail = 0, skipped = 0;

    for (let i = 0; i < STOCKS.length; i++) {
        const [code, name, market] = STOCKS[i];
        if (existingStocks[code]) {
            skipped++;
            console.log(`[${i+1}/${STOCKS.length}] ${code} ${name} ↻ 跳过`);
            continue;
        }
        try {
            const data = await downloadStock(code, name, market);
            if (data) {
                results.push(data);
                success++;
                console.log(`[${i+1}/${STOCKS.length}] ${code} ${name} ✓  ${data.startDate} ~ ${data.endDate}  ${data.totalBars}条`);
                if (success % 5 === 0) {
                    writeFileSync('data/stocks.json', JSON.stringify({ downloadedAt: new Date().toISOString(), total: results.length, stocks: results }));
                }
            } else {
                fail++;
            }
            await sleep(500);
        } catch (e) {
            fail++;
            console.log(`[${i+1}/${STOCKS.length}] ${code} ${name} ✗ ${e.message}`);
            await sleep(3000);
        }
    }

    writeFileSync('data/stocks.json', JSON.stringify({ downloadedAt: new Date().toISOString(), total: results.length, stocks: results }));

    console.log(`\n完成: ${success} 只新增, ${skipped} 只跳过, ${fail} 只失败`);
    console.log(`总计 ${results.length} 只股票`);
}

main().catch(e => { console.error(e); process.exit(1); });
