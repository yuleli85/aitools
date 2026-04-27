// 策略集合
import { MomentumStrategy } from "./momentum.js";
import { MeanReversionStrategy } from "./meanReversion.js";
import { OvernightStrategy } from "./overnight.js";
import { GapStrategy } from "./gap.js";
import { ComboStrategy } from "./combo.js";
import { LeverageTrendStrategy } from "./leverageTrend.js";
import { MomentumRotationStrategy } from "./momentumRotation.js";

export {
    MomentumStrategy,
    MeanReversionStrategy,
    OvernightStrategy,
    GapStrategy,
    ComboStrategy,
    LeverageTrendStrategy,
    MomentumRotationStrategy,
};

export const ALL_STRATEGIES = [
    MomentumStrategy,
    MeanReversionStrategy,
    OvernightStrategy,
    GapStrategy,
    ComboStrategy,
    LeverageTrendStrategy,
    MomentumRotationStrategy,
];
