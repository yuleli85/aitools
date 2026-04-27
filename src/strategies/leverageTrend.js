// 趋势跟踪策略 - 使用杠杆ETF
// 核心思路：只在强势时使用杠杆，弱势时空仓
export class LeverageTrendStrategy {
    get name() { return "leverage_trend"; }
    get description() { return "杠杆趋势：仅在强势时买入杠杆ETF，弱势空仓"; }

    constructor(params = {}) {
        this.maPeriod = params.maPeriod || 20;
        this.rsiLower = params.rsiLower ?? 45;
        this.rsiUpper = params.rsiUpper ?? 70;
    }

    getSignalFn() {
        const maPeriod = this.maPeriod;
        const rsiLower = this.rsiLower;
        const rsiUpper = this.rsiUpper;

        return (symbol, data, date, index) => {
            if (index < maPeriod + 5) return false;
            const row = data[index];
            const maKey = `ma${maPeriod}`;

            // 只在杠杆ETF上交易
            if (!symbol.startsWith("T") && !symbol.startsWith("S") &&
                symbol !== "UPRO" && symbol !== "FAS" && symbol !== "TECL" &&
                symbol !== "CURE" && symbol !== "NAIL" && symbol !== "WEBL") return false;

            // 价格在均线上方
            if (!row[maKey] || row.close <= row[maKey]) return false;

            // RSI在强势区间但不过热
            if (row.rsi === null || row.rsi < rsiLower || row.rsi > rsiUpper) return false;

            // 近期动量向上
            const past5 = data[index - 5].close;
            if ((row.close - past5) / past5 < 0) return false;

            return true;
        };
    }

    getExitFn() {
        const maPeriod = this.maPeriod;
        return (symbol, data, date, index, trade) => {
            const row = data[index];
            const maKey = `ma${maPeriod}`;

            // 跌破均线即平仓
            return row[maKey] && row.close < row[maKey];
        };
    }
}
