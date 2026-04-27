// 风险指标计算
export function calculateRiskMetrics(result) {
    const returns = result.dailyReturns;

    // 连续亏损
    let losingStreak = 0;
    let maxLosingStreak = 0;
    for (const r of returns) {
        if (r < 0) {
            losingStreak++;
            maxLosingStreak = Math.max(maxLosingStreak, losingStreak);
        } else {
            losingStreak = 0;
        }
    }

    // VaR (95%)
    const sortedReturns = [...returns].sort((a, b) => a - b);
    const var95Index = Math.floor(sortedReturns.length * 0.05);
    const var95 = sortedReturns[var95Index] || 0;

    // CVaR
    const tailReturns = sortedReturns.slice(0, var95Index + 1);
    const cvar95 = tailReturns.length > 0
        ? tailReturns.reduce((a, b) => a + b, 0) / tailReturns.length
        : var95;

    const gains = returns.filter(r => r > 0);
    const losses = returns.filter(r => r < 0);

    return {
        maxLosingStreak,
        var95,
        cvar95,
        bestDay: Math.max(...returns),
        worstDay: Math.min(...returns),
        avgGain: gains.length > 0 ? gains.reduce((a, b) => a + b, 0) / gains.length : 0,
        avgLoss: losses.length > 0 ? losses.reduce((a, b) => a + b, 0) / losses.length : 0,
    };
}

export function strategyScore(result) {
    // 年化收益评分 (目标100%+)
    const retScore = Math.min(result.annualReturn / 1.0, 1.0) * 30;

    // 夏普评分 (目标>2)
    const sharpeScore = Math.min(result.sharpeRatio / 2.0, 1.0) * 25;

    // 回撤评分 (目标<-10%)
    const ddScore = Math.max(0, Math.min(1 + result.maxDrawdown / 0.1, 1)) * 20;

    // 胜率评分 (目标>60%)
    const wrScore = Math.min(result.winRate / 0.6, 1.0) * 15;

    // 盈亏比评分 (目标>2)
    const pfScore = Math.min(result.profitFactor / 2.0, 1.0) * 10;

    return Math.round(retScore + sharpeScore + ddScore + wrScore + pfScore, 1);
}
