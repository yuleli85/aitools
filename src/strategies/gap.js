// 跳空缺口策略
export class GapStrategy {
    get name() { return "gap_reversal"; }
    get description() { return "跳空缺口：跳空低开做多，预期缺口回补"; }

    getSignalFn() {
        return (symbol, data, date, index) => {
            if (index < 2) return false;
            const row = data[index];
            const prevClose = data[index - 1].close;

            // 跳空低开超过1.5%，做多
            const gapPct = (row.open - prevClose) / prevClose;
            return gapPct < -0.015;
        };
    }

    getExitFn() {
        return (symbol, data, date, index, trade) => {
            const row = data[index];
            const prevClose = data[Math.max(0, index - 1)].close;
            const entryDate = new Date(trade.entryDate);
            const currentDate = new Date(date);
            const holding = Math.round((currentDate - entryDate) / 86400000);

            // 缺口回补或持有超过3天
            return row.close >= prevClose * 0.99 || holding >= 3;
        };
    }
}
