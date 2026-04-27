// 报告生成
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { strategyScore, calculateRiskMetrics } from "../risk/metrics.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function pct(n) {
    return (n >= 0 ? "+" : "") + (n * 100).toFixed(1) + "%";
}

function formatMoney(n) {
    return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

export function generateReport(results, outputDir = "output") {
    const outPath = path.join(process.cwd(), outputDir);
    if (!fs.existsSync(outPath)) fs.mkdirSync(outPath, { recursive: true });

    console.log("\n" + "=".repeat(80));
    console.log("                    量化策略回测报告");
    console.log("=".repeat(80));

    // 策略对比表
    console.log("\n--- 策略对比 ---\n");

    const headers = ["策略", "年化收益", "最大回撤", "夏普", "胜率", "盈亏比", "交易次数", "评分"];
    const tableData = [];

    for (const r of results) {
        const score = strategyScore(r);
        tableData.push([
            r.strategyName,
            pct(r.annualReturn),
            pct(r.maxDrawdown),
            r.sharpeRatio.toFixed(2),
            (r.winRate * 100).toFixed(1) + "%",
            r.profitFactor === Infinity ? "Inf" : r.profitFactor.toFixed(2),
            String(r.totalTrades),
            score.toFixed(1),
        ]);
    }

    // 简单的表格输出
    const colWidths = headers.map((h, i) => {
        const maxLen = Math.max(h.length, ...tableData.map(row => row[i].length));
        return maxLen + 2;
    });

    const headerLine = headers.map((h, i) => h.padEnd(colWidths[i])).join("|");
    const separator = colWidths.map(w => "-".repeat(w)).join("+");
    console.log(headerLine);
    console.log(separator);
    for (const row of tableData) {
        console.log(row.map((cell, i) => cell.padEnd(colWidths[i])).join("|"));
    }

    // 最佳策略
    const best = results.reduce((a, b) => strategyScore(a) > strategyScore(b) ? a : b);
    const yearsToDouble = best.annualReturn > 0
        ? Math.log(2) / Math.log(1 + best.annualReturn)
        : Infinity;

    console.log(`\n*** 最佳策略: ${best.strategyName} ***`);
    console.log(`  初始资金: ${formatMoney(best.initialCapital)}`);
    console.log(`  最终资金: ${formatMoney(best.finalCapital)}`);
    console.log(`  总收益:   ${pct(best.totalReturn)}`);
    console.log(`  年化收益: ${pct(best.annualReturn)}`);
    console.log(`  翻倍所需: ${yearsToDouble.toFixed(1)} 年 (如果保持该收益)`);

    // 风险指标
    const risk = calculateRiskMetrics(best);
    console.log(`\n  风险指标:`);
    console.log(`  - 95% VaR: ${pct(risk.var95)}`);
    console.log(`  - 95% CVaR: ${pct(risk.cvar95)}`);
    console.log(`  - 最佳单日: ${pct(risk.bestDay)}`);
    console.log(`  - 最差单日: ${pct(risk.worstDay)}`);
    console.log(`  - 平均盈利: ${pct(risk.avgGain)}`);
    console.log(`  - 平均亏损: ${pct(risk.avgLoss)}`);
    console.log(`  - 最大连亏: ${risk.maxLosingStreak} 天`);

    // 生成图表数据（CSV格式，可用Excel打开）
    _saveEquityCurveCSV(best, outPath);
    _saveTradesCSV(best, outPath);
    _saveAnalysis(best, results, outPath);

    console.log(`\n数据已保存到: ${outPath}/`);
    console.log("=".repeat(80));
}

function _saveEquityCurveCSV(result, outPath) {
    let csv = "date,equity\n";
    for (const e of result.equityHistory) {
        csv += `${e.date},${e.equity.toFixed(2)}\n`;
    }
    fs.writeFileSync(path.join(outPath, "equity_curve.csv"), csv);
    console.log(`  -> equity_curve.csv (资金曲线数据)`);
}

function _saveTradesCSV(result, outPath) {
    let csv = "entryDate,exitDate,symbol,entryPrice,exitPrice,shares,pnl,pnlPct,holdingDays,exitReason\n";
    for (const t of result.trades) {
        csv += `${t.entryDate},${t.exitDate},${t.symbol},${t.entryPrice.toFixed(2)},${t.exitPrice.toFixed(2)},${t.shares},${t.pnl.toFixed(2)},${(t.pnlPct * 100).toFixed(2)}%,${t.holdingDays},${t.exitReason}\n`;
    }
    fs.writeFileSync(path.join(outPath, "trades.csv"), csv);
    console.log(`  -> trades.csv (交易记录，共${result.trades.length}笔)`);
}

function _saveAnalysis(best, allResults, outPath) {
    const yearsToDouble = best.annualReturn > 0
        ? Math.log(2) / Math.log(1 + best.annualReturn)
        : Infinity;

    let analysis = `策略分析报告\n`;
    analysis += `=${"=".repeat(59)}\n\n`;
    analysis += `最佳策略: ${best.strategyName}\n`;
    analysis += `年化收益率: ${(best.annualReturn * 100).toFixed(1)}%\n`;
    analysis += `翻倍时间: ${yearsToDouble.toFixed(1)} 年\n`;
    analysis += `最大回撤: ${(best.maxDrawdown * 100).toFixed(1)}%\n`;
    analysis += `夏普比率: ${best.sharpeRatio.toFixed(2)}\n\n`;

    analysis += `所有策略排名:\n`;
    const ranked = [...allResults].sort((a, b) => strategyScore(b) - strategyScore(a));
    for (let i = 0; i < ranked.length; i++) {
        const r = ranked[i];
        analysis += `  ${i + 1}. ${r.strategyName}: 年化${(r.annualReturn * 100).toFixed(1)}%, 评分${strategyScore(r).toFixed(1)}\n`;
    }

    analysis += `\n结论与建议:\n`;
    if (best.annualReturn >= 1.0) {
        analysis += `策略年化收益超过100%，理论上可实现翻倍目标。\n`;
        analysis += `但请注意：历史回测不代表未来收益，实盘需考虑滑点、手续费等。\n`;
    } else if (best.annualReturn >= 0.2) {
        analysis += `策略表现尚可，但未达成年翻倍目标。\n`;
        analysis += `可考虑：1) 使用杠杆ETF (如TQQQ, SOXL) 2) 优化入场时机 3) 结合多策略。\n`;
    } else {
        analysis += `当前策略收益较低，需要优化或寻找新方法。\n`;
    }

    analysis += `\n重要风险提示:\n`;
    analysis += `1. 历史回测不代表未来表现\n`;
    analysis += `2. 年化100%收益极难持续实现（巴菲特年化约20%）\n`;
    analysis += `3. 高收益必然伴随高风险，可能面临大幅回撤\n`;
    analysis += `4. 请只用能承受损失的资金进行交易\n`;
    analysis += `5. 建议先用纸面交易或小资金验证策略有效性\n`;

    fs.writeFileSync(path.join(outPath, "analysis.txt"), analysis);
    console.log(`  -> analysis.txt (分析报告)`);
}
