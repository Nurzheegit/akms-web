"""Causal feature engineering: every per-key baseline uses only past windows (shift(1))."""
from __future__ import annotations

import numpy as np
import pandas as pd

from .simulate import ARCH_NAMES

BASE_FEATURES = ["ops_count", "failed_ratio"]
MIX_Z = ["decrypt_share_z", "genkey_share_z", "meta_share_z", "entropy_z"]
Z_COLS = ["ops_z", "failed_z", "denied_z", "bytes_z", "clients_z", "ips_z", "latency_z"] + MIX_Z
TEMPORAL_FEATURES = (
    [f"{c}_lag1" for c in ["ops_z", "failed_z", "denied_z", "ips_z"]]
    + [f"{c}_mean3" for c in ["ops_z", "failed_z", "denied_z", "ips_z", "latency_z"]]
    + [f"{c}_max4" for c in ["ops_z", "failed_z", "denied_z", "ips_z"]]
    + ["z_peak", "anomaly_run", "ops_z_ewma", "failed_z_ewma", "ops_z_vs_peers", "failed_z_vs_peers", "ips_z_vs_peers"]
)
ARCH_COLS = [f"arch_{a}" for a in ARCH_NAMES]
EXTRA_FEATURES = [
    "distinct_clients", "unique_ips", "new_ip_ratio", "new_client_flag", "geo_novel", "bytes_mean_kb", "p95_latency_ms",
    "denied_ratio", "throttled_ratio", "decrypt_share", "genkey_share", "meta_share", "op_entropy",
    "ops_z", "failed_z", "denied_z", "bytes_z", "clients_z", "ips_z", "latency_z", "ops_ratio",
    "decrypt_share_z", "genkey_share_z", "meta_share_z", "entropy_z",
    "fleet_ops_z", "fleet_failed_z", "off_hours", "criticality", "key_age_days",
] + ARCH_COLS
FULL_FEATURES = BASE_FEATURES + EXTRA_FEATURES + TEMPORAL_FEATURES
LONG_FEATURES = ["ops_z28", "failed_z28", "ips_z28", "ops_trend", "hot_count_7d", "since_last_hot", "max_z_28d"]
CORE_FEATURES = BASE_FEATURES + EXTRA_FEATURES  # without temporal context (ablation)
FULL_FEATURES = FULL_FEATURES + LONG_FEATURES   # + long history (2-4 weeks)
WARMUP_WINDOWS = 28  # 7 days of history required for a baseline


def _z(df, col, window=7):
    """z-score of the current value against the same key and time-of-day block over the previous 7 days."""
    g = df.groupby(["key_id", "hour_block"])[col]
    mean = g.transform(lambda s: s.shift(1).rolling(window, min_periods=window // 2).mean())
    std = g.transform(lambda s: s.shift(1).rolling(window, min_periods=window // 2).std())
    z = ((df[col] - mean) / (std + 1e-6 + 0.1 * mean.abs() + 0.05)).clip(-10, 30)
    return z, mean


def add_features(df: pd.DataFrame) -> pd.DataFrame:
    df = df.sort_values(["key_id", "window_idx"]).reset_index(drop=True).copy()
    ops = df["ops_count"].clip(lower=1)
    df["denied_ratio"] = df["access_denied_count"] / ops
    df["throttled_ratio"] = df["throttled_count"] / ops
    shares = np.stack([df[c] / ops for c in ["decrypt_count", "encrypt_count", "genkey_count", "sign_count", "metadata_count"]], axis=1)
    df["decrypt_share"], df["genkey_share"], df["meta_share"] = shares[:, 0], shares[:, 2], shares[:, 4]
    df["op_entropy"] = -(np.where(shares > 0, shares * np.log(np.maximum(shares, 1e-12)), 0)).sum(axis=1)
    for col, name in [("ops_count", "ops"), ("failed_ratio", "failed"), ("denied_ratio", "denied"), ("bytes_mean_kb", "bytes"),
                      ("distinct_clients", "clients"), ("unique_ips", "ips"), ("p95_latency_ms", "latency"),
                      ("decrypt_share", "decrypt_share"), ("genkey_share", "genkey_share"), ("meta_share", "meta_share"), ("op_entropy", "entropy")]:
        df[f"{name}_z"], mean = _z(df, col)
        if name == "ops":
            df["ops_ratio"] = (df[col] / (mean + 1.0)).clip(0, 30)
    # fleet context: is the whole fleet deviating at the same time (incident) or only this key (attack)?
    df["fleet_ops_z"] = df.groupby("window_idx")["ops_z"].transform("median")
    df["fleet_failed_z"] = df.groupby("window_idx")["failed_z"].transform("median")
    # temporal context of the same key: attacks last several windows, so recent deviations are informative
    g = df.groupby("key_id")
    for c in ["ops_z", "failed_z", "denied_z", "ips_z"]:
        df[f"{c}_lag1"] = g[c].shift(1)
        df[f"{c}_max4"] = g[c].transform(lambda s: s.rolling(4, min_periods=1).max())
    for c in ["ops_z", "failed_z", "denied_z", "ips_z", "latency_z"]:
        df[f"{c}_mean3"] = g[c].transform(lambda s: s.rolling(3, min_periods=1).mean())
    df["z_peak"] = df[Z_COLS].max(axis=1)
    hot = (df["z_peak"] > 3).astype(int)
    df["anomaly_run"] = hot.groupby([df["key_id"], (hot == 0).groupby(df["key_id"]).cumsum()]).cumsum()
    for c in ["ops_z", "failed_z"]:
        df[f"{c}_ewma"] = g[c].transform(lambda s: s.ewm(alpha=0.5, adjust=False).mean())
    # deviation relative to peers: same service archetype in the same window (separates incidents from attacks)
    for c in ["ops_z", "failed_z", "ips_z"]:
        df[f"{c}_vs_peers"] = df[c] - df.groupby(["archetype", "window_idx"])[c].transform("median")
    # long history (weeks): slow drift and repeated earlier alerts of the same key, past windows only
    for c, name in [("ops_count", "ops"), ("failed_ratio", "failed"), ("unique_ips", "ips")]:
        df[f"{name}_z28"], _ = _z(df, c, window=28)
    r7 = g["ops_count"].transform(lambda s: s.shift(1).rolling(28, min_periods=14).mean())
    r28 = g["ops_count"].transform(lambda s: s.shift(1).rolling(112, min_periods=28).mean())
    df["ops_trend"] = (r7 / (r28 + 1.0)).clip(0, 10)
    hot_prev = hot.groupby(df["key_id"]).shift(1).fillna(0)
    df["hot_count_7d"] = hot_prev.groupby(df["key_id"]).transform(lambda s: s.rolling(28, min_periods=1).sum())
    idx = df["window_idx"].where(hot_prev == 1)
    last_hot = idx.groupby(df["key_id"]).ffill()
    df["since_last_hot"] = (df["window_idx"] - last_hot).fillna(400).clip(upper=400)
    df["max_z_28d"] = df["z_peak"].groupby(df["key_id"]).transform(lambda s: s.shift(1).rolling(112, min_periods=1).max())
    df["off_hours"] = (df["hour_block"] == 0).astype(int)
    for a, c in zip(ARCH_NAMES, ARCH_COLS):
        df[c] = (df["archetype"] == a).astype(int)
    df = df[df["window_idx"] >= WARMUP_WINDOWS].reset_index(drop=True)
    return df.fillna(0)
