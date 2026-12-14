"""Risk engine: the ML model of the thesis scoring a replayed telemetry stream."""
import threading

import joblib
import numpy as np
import pandas as pd

from . import config
from .ml.features import add_features
from .ml.simulate import simulate

SEED, DAYS, START_DAY = 2026, 90, 30


class RiskEngine:
    def __init__(self, n_keys: int):
        art = joblib.load(config.MODEL_PATH)
        self.model, self.calibrator, self.features = art["model"], art["calibrator"], art["features"]
        self.importance = art.get("feature_importance", {})
        self.lock = threading.RLock()
        self.raw = simulate(seed=SEED, n_keys=n_keys, days=DAYS, intensity=1.0)
        self.cursor = START_DAY * 4
        self._score()

    def _score(self) -> None:
        df = add_features(self.raw)
        df["risk"] = self.calibrator.predict(self.model.predict_proba(df[self.features])[:, 1])
        self.scored = df.set_index(["key_id", "window_idx"], drop=False).sort_index()

    def profile(self, fleet_index: int) -> dict:
        row = self.raw[self.raw.key_id == fleet_index].iloc[0]
        return {"service": str(row.archetype), "criticality": int(row.criticality)}

    def row(self, fleet_index: int, window: int) -> pd.Series:
        return self.scored.loc[(fleet_index, window)]

    @property
    def last_window(self) -> int:
        return int(self.raw.window_idx.max())

    def advance(self) -> int:
        with self.lock:
            self.cursor = self.cursor + 1 if self.cursor < self.last_window else START_DAY * 4
            return self.cursor

    def inject_attack(self, fleet_index: int, windows: int = 4) -> None:
        """Turns the next windows of one key into a credential-stuffing and mass-decrypt attack,
        then re-runs feature engineering and the model exactly as for any other traffic."""
        with self.lock:
            r = self.raw
            sel = (r.key_id == fleet_index) & r.window_idx.between(self.cursor + 1, self.cursor + windows)
            usual = max(float(r.loc[(r.key_id == fleet_index), "ops_count"].median()), 20.0)
            n = int(sel.sum())
            if not n:
                return
            ops = np.full(n, int(usual * 6))
            failed = (ops * 0.45).astype(int)
            r.loc[sel, "ops_count"] = ops
            r.loc[sel, "decrypt_count"] = (ops * 0.9).astype(int)
            r.loc[sel, "failed_count"] = failed
            r.loc[sel, "access_denied_count"] = (failed * 0.85).astype(int)
            r.loc[sel, "failed_ratio"] = failed / ops
            r.loc[sel, "unique_ips"] = 40
            r.loc[sel, "new_ip_ratio"] = 0.8
            r.loc[sel, "new_ip_flag"] = 1
            r.loc[sel, "geo_novel"] = 1
            r.loc[sel, "bytes_mean_kb"] = r.loc[sel, "bytes_mean_kb"].clip(lower=2.0) * 4
            r.loc[sel, "is_attack"] = 1
            self._score()


_engine = None


def engine() -> RiskEngine:
    global _engine
    if _engine is None:
        _engine = RiskEngine(config.FLEET_KEYS)
    return _engine
