// 隔夜效应策略 - 基于学术研究
// 美股长期收益中绝大部分来自隔夜（收盘到次日开盘）
export class OvernightStrategy {
    get name() { return "overnight_anomaly"; }
    get description() { return "隔夜效应：尾盘买入，次日开盘卖出，捕捉隔夜收益"; }

    getSignalFn() {
        return (symbol, data, date, index) => {
            if (index < 10) return false;
            const row = data[index];

            // 趋势过滤：只在上升趋势中做多隔夜
            if (!row.ma10 || row.close < row.ma10) return false;

            // 近期不能有大幅下跌
            if (index >= 5) {
                const pastClose = data[index - 5].close;
                const drawdown = (row.close - pastClose) / pastClose;
                if (drawdown < -0.05) return false;
            }

            // 波动率不能太高
            if (row.volatility20 !== null && row.volatility20 > 0.5) return false;

            return true;
        };
    }

    getExitFn() {
        // 次日即卖出（隔夜策略的核心）
        return () => true;
    }
}
