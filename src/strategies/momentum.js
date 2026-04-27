// 动量策略
export class MomentumStrategy {
    get name() { return "momentum"; }
    get description() { return "动量策略：买入强势股，跟随趋势"; }

    getSignalFn() {
        return (symbol, data, date, index) => {
            if (index < 20) return false;
            const row = data[index];

            // 价格在短期均线上方
            if (!row.ma5 || !row.ma10) return false;
            if (row.close <= row.ma5 || row.ma5 <= row.ma10) return false;

            // RSI在强势区间
            if (row.rsi === null || row.rsi < 50 || row.rsi > 75) return false;

            // 5日动量为正
            const pastClose = data[index - 5].close;
            const momentum5d = (row.close - pastClose) / pastClose;
            if (momentum5d < 0.01) return false;

            // 成交量不低于近期平均的80%
            const recentVols = data.slice(Math.max(0, index - 20), index).map(d => d.volume);
            const avgVol = recentVols.reduce((a, b) => a + b, 0) / recentVols.length;
            if (row.volume < avgVol * 0.8) return false;

            return true;
        };
    }

    getExitFn() {
        return (symbol, data, date, index, trade) => {
            // 跌破5日均线平仓
            const row = data[index];
            return row.ma5 && row.close < row.ma5;
        };
    }
}
