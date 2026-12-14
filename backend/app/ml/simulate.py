"""Reproducible simulator of cryptographic-key usage telemetry (KMS / Vault audit-log style).

Each row is one 6-hour window of one key, aggregated from simulated API calls. The structure follows what
operators see in cloud KMS audit logs: operation mix (Decrypt, Encrypt, GenerateDataKey, Sign, metadata calls),
error types (AccessDenied, Throttling, other), caller principals, source IPs, latency and payload size.

Realism features: six service archetypes with their own rhythm (cron batches, autoscaled web apps, static DB
servers ...), heavy-tailed and autocorrelated traffic, trends, month-end peaks, bursts, logging gaps, fleet-wide
incidents (many keys show errors at once), deployments, vulnerability scanners that look like attacks but are
benign, and attacks of seven kinds with a per-episode stealth level (stealthy attackers hide in normal variation).
Parameters are plausible assumptions, NOT calibrated on a real organisation's logs.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

SEED = 42
N_KEYS = 1200
DAYS = 120
WPD = 4  # windows per day
START = pd.Timestamp("2026-01-01")
OPS = ["decrypt", "encrypt", "generate_data_key", "sign", "metadata"]
ATTACK_TYPES = ["credential_stuffing", "stolen_token_use", "mass_decrypt", "recon_enumeration",
                "low_and_slow", "privilege_abuse", "datakey_abuse"]
ATTACK_P = [0.15, 0.22, 0.12, 0.13, 0.15, 0.13, 0.10]
EPISODES_PER_KEY_110D = 0.6

# lam: log-normal (mu, sigma) of base ops per window; diurnal: multipliers for 00-06, 06-12, 12-18, 18-24
ARCH = {
    "web_app":   dict(p=.35, lam=(5.4, .9), diurnal=[.35, 1.0, 1.3, .8], weekend=.7, ar=(.55, .28), mix=[.72, .08, .15, .0, .05],
                      err=(1.0, 120), clients=(3, 30), ips=(4, 40), churn=.07, bytes=(1.6, .5), lat=(12, 3), geo=.0005),
    "batch_etl": dict(p=.20, lam=(5.9, 1.0), diurnal=[1.4, .10, .10, .25], weekend=.9, ar=(.30, .35), mix=[.45, .15, .38, .0, .02],
                      err=(1.0, 200), clients=(1, 6), ips=(1, 6), churn=.03, bytes=(2.4, .5), lat=(18, 4), geo=.0003, month_end=3.0),
    "ci_signing": dict(p=.10, lam=(3.8, 1.1), diurnal=[.1, 1.2, 1.6, .5], weekend=.15, ar=(.4, .6), mix=[.05, .05, .1, .78, .02],
                       err=(1.0, 60), clients=(2, 12), ips=(2, 12), churn=.10, bytes=(1.0, .4), lat=(25, 5), geo=.0005),
    "db_tde":    dict(p=.15, lam=(5.0, .7), diurnal=[1.0, 1.0, 1.0, 1.0], weekend=1.0, ar=(.7, .08), mix=[.55, .43, .0, .0, .02],
                      err=(1.0, 400), clients=(1, 3), ips=(1, 3), churn=.001, bytes=(3.0, .3), lat=(8, 2), geo=.0001),
    "human_admin": dict(p=.10, lam=(2.2, .9), diurnal=[.05, 1.3, 1.5, .25], weekend=.1, ar=(.3, .5), mix=[.15, .05, .05, .05, .70],
                        err=(1.0, 25), clients=(1, 4), ips=(1, 4), churn=.015, bytes=(.6, .4), lat=(30, 8), geo=.01),
    "legacy_rare": dict(p=.10, lam=(1.6, 1.2), diurnal=[.6, 1.0, 1.0, .8], weekend=.8, ar=(.2, .7), mix=[.6, .3, .0, .0, .1],
                        err=(1.0, 40), clients=(1, 3), ips=(1, 3), churn=.0005, bytes=(1.2, .5), lat=(20, 6), geo=.0003),
}
ARCH_NAMES = list(ARCH)


def _chain_binomial(rng, n, p):
    """Sample counts of K categories (rows of p sum to 1) for n_t trials per window (vectorised)."""
    out = np.zeros(p.shape, dtype=int)
    rem, rest = n.astype(int).copy(), np.ones(len(n))
    for j in range(p.shape[1] - 1):
        q = np.clip(p[:, j] / np.maximum(rest, 1e-9), 0, 1)
        out[:, j] = rng.binomial(rem, q)
        rem -= out[:, j]
        rest = rest - p[:, j]
    out[:, -1] = rem
    return out


def _ar1(rng, n, phi, sigma):
    e = rng.normal(0, sigma, n)
    x = np.zeros(n)
    for t in range(1, n):
        x[t] = phi * x[t - 1] + e[t]
    return x


def simulate(seed: int = SEED, n_keys: int = N_KEYS, days: int = DAYS, intensity: float = 1.0) -> pd.DataFrame:
    """intensity scales how pronounced attacks are (1.0 default, lower = harder). Seeded and deterministic."""
    rng = np.random.default_rng(seed)
    n_win = days * WPD
    idx = np.arange(n_win)
    block, day = idx % WPD, idx // WPD
    weekend = ((day % 7) >= 5).astype(int)

    # fleet-wide incidents: many keys show retries/throttling at once (benign, correlated across keys)
    incidents = [(int(rng.integers(20 * WPD, n_win - 8)), int(rng.integers(2, 7)), rng.uniform(.2, .5)) for _ in range(max(1, days // 40))]

    frames = []
    for k in range(n_keys):
        name = rng.choice(ARCH_NAMES, p=[ARCH[a]["p"] for a in ARCH_NAMES])
        A = ARCH[name]
        crit = int(rng.choice([1, 2, 3], p=[.5, .3, .2]))
        base = rng.lognormal(*A["lam"])
        log_int = np.log(base) + np.log(np.array(A["diurnal"])[block])
        log_int += np.where(weekend == 1, np.log(A["weekend"]), 0.0)
        log_int += rng.normal(0, .15) * day / 100 + _ar1(rng, n_win, *A["ar"])  # slow trend + autocorrelated noise
        if "month_end" in A:
            log_int += np.where((day % 30) >= 27, np.log(A["month_end"]), 0.0)
        burst = rng.random(n_win) < .01
        for t in np.flatnonzero(burst):
            log_int[t:t + int(rng.integers(1, 4))] += rng.lognormal(.8, .5)
        load = np.exp(log_int - np.log(base))
        lam_t = np.exp(log_int)

        mix = rng.dirichlet(np.array(A["mix"]) * 60 + 0.05)
        mix_t = np.tile(mix, (n_win, 1))
        err_t = np.full(n_win, rng.beta(A["err"][0], A["err"][1]))
        deny_share = np.full(n_win, .35)
        thr_share = np.full(n_win, .25)
        ops_mult = np.ones(n_win)
        new_ip = np.where(rng.random(n_win) < A["churn"], rng.uniform(.02, .25, n_win), 0.0)
        geo_p = np.full(n_win, A["geo"])
        bytes_mult = np.ones(n_win)
        lat_mult = np.ones(n_win)
        new_client = (rng.random(n_win) < .004).astype(int)
        night_boost = np.zeros(n_win)

        # incidents (affect ~30% of keys): retry storms, throttling, higher latency
        for s, ln, sev in incidents:
            if rng.random() < .3:
                sl = slice(s, s + ln)
                ops_mult[sl] *= 1.4; err_t[sl] += sev * rng.uniform(.3, 1.0); thr_share[sl] = .6; lat_mult[sl] *= 2.5
        # deployments: new clients and IPs, short error bump
        for t in np.flatnonzero(rng.random(n_win) < .004):
            sl = slice(t, t + int(rng.integers(1, 3)))
            new_client[sl] = 1; new_ip[sl] = np.maximum(new_ip[sl], rng.uniform(.3, .8)); err_t[sl] += rng.uniform(.03, .2)
        # vulnerability scanners / audits: metadata calls, access denied, new IP (benign, label = 0)
        for t in np.flatnonzero(rng.random(n_win) < .0015):
            sl = slice(t, t + int(rng.integers(1, 3)))
            ops_mult[sl] *= rng.uniform(1.5, 4); mix_t[sl, 4] += .4; new_ip[sl] = np.maximum(new_ip[sl], rng.uniform(.2, .7))
            err_t[sl] += rng.uniform(.1, .4); deny_share[sl] = .8; geo_p[sl] = .3

        is_attack = np.zeros(n_win, dtype=int)
        a_type = np.array([""] * n_win, dtype=object)
        episode = np.full(n_win, -1)
        stealth_col = np.zeros(n_win)
        for e in range(rng.poisson(EPISODES_PER_KEY_110D * (days - 10) / 110)):
            length = int(np.clip(rng.geometric(.18) + 1, 2, 16))
            start = int(rng.integers(10 * WPD, n_win - length))
            kind = rng.choice(ATTACK_TYPES, p=ATTACK_P)
            stealth = rng.beta(1.2, 2.2)
            f = intensity * (1 - .8 * stealth)
            ramp = np.minimum(1, .5 + .25 * np.arange(length))  # attacks ramp up
            sl = slice(start, start + length)
            u = lambda a, b: rng.uniform(a, b, length)
            mult = lambda a, b: 1 + (u(a, b) - 1) * f * ramp
            if kind == "credential_stuffing":
                ops_mult[sl] *= mult(1.5, 5); err_t[sl] += u(.2, .7) * f * ramp; deny_share[sl] = .85
                new_ip[sl] = np.maximum(new_ip[sl], u(.2, .9) * f * ramp); geo_p[sl] = np.maximum(geo_p[sl], .3 * f)
            elif kind == "stolen_token_use":
                ops_mult[sl] *= mult(1.1, 2.5); mix_t[sl, 0] += .15 * f; err_t[sl] += u(0, .03) * f
                new_ip[sl] = np.maximum(new_ip[sl], (rng.random(length) < .6) * u(.05, .5) * f); geo_p[sl] = np.maximum(geo_p[sl], .4 * f)
                night_boost[sl] = f
            elif kind == "mass_decrypt":
                ops_mult[sl] *= mult(4, 15); mix_t[sl, 0] += .25 * f; bytes_mult[sl] *= mult(2, 6); lat_mult[sl] *= mult(1, 2)
                err_t[sl] += u(0, .1) * f; thr_share[sl] = .7
            elif kind == "recon_enumeration":
                ops_mult[sl] *= mult(1.2, 3); mix_t[sl, 4] += .4 * f; err_t[sl] += u(.1, .4) * f; deny_share[sl] = .8
                new_ip[sl] = np.maximum(new_ip[sl], u(.2, .8) * f); geo_p[sl] = np.maximum(geo_p[sl], .2 * f)
            elif kind == "low_and_slow":
                ops_mult[sl] *= mult(1.05, 1.3); err_t[sl] += u(.01, .05) * f
                new_ip[sl] = np.maximum(new_ip[sl], (rng.random(length) < .2) * u(0, .15) * f)
            elif kind == "privilege_abuse":
                ops_mult[sl] *= mult(1.0, 1.6); mix_t[sl, 4] += .1 * f; mix_t[sl, 2] += .1 * f; err_t[sl] += u(0, .03) * f
                geo_p[sl] = np.maximum(geo_p[sl], .3 * f); night_boost[sl] = f
            else:  # datakey_abuse
                ops_mult[sl] *= mult(1.5, 4); mix_t[sl, 2] += .3 * f; bytes_mult[sl] *= mult(1, 1.4); err_t[sl] += u(0, .04) * f
            is_attack[sl] = 1; a_type[sl] = kind; episode[sl] = k * 100 + e; stealth_col[sl] = stealth

        lam_eff = lam_t * ops_mult + np.where(block == 0, night_boost * base * rng.uniform(.5, 2, n_win), 0)
        ops = rng.poisson(lam_eff * rng.gamma(6, 1 / 6, n_win))
        gap = rng.random(n_win) < .002  # logging gaps: the collector lost the window
        ops[gap] = 0
        mix_t = np.clip(mix_t, 1e-4, None); mix_t /= mix_t.sum(1, keepdims=True)
        op_counts = _chain_binomial(rng, ops, mix_t)
        err_t = np.clip(err_t, 0, .95)
        failed = rng.binomial(ops, err_t)
        denied = rng.binomial(failed, np.clip(deny_share, 0, 1))
        throttled = rng.binomial(failed - denied, np.clip(thr_share / np.maximum(1 - deny_share, .05), 0, 1))
        load_r = np.clip(load * ops_mult, .05, 60)
        clients = np.minimum(ops, 1 + rng.poisson(rng.uniform(*A["clients"]) * np.sqrt(load_r) * .7))
        n_ips = rng.uniform(*A["ips"])
        ips = np.minimum(ops, 1 + rng.poisson(n_ips * np.sqrt(load_r) * .5))
        ips = np.maximum(ips, np.ceil(new_ip * ops)).astype(int)
        ips = np.minimum(ips, np.maximum(ops, 0))
        lat_p95 = A["lat"][0] * (1 + .6 * np.clip(load_r - 1, 0, 6)) * lat_mult * rng.lognormal(0, .15, n_win) * (1 + A["lat"][1] / 30 * rng.random(n_win))
        bytes_kb = np.exp(rng.normal(A["bytes"][0], A["bytes"][1])) * bytes_mult * rng.lognormal(0, .25, n_win)
        geo = (rng.random(n_win) < geo_p).astype(int)

        frames.append(pd.DataFrame({
            "key_id": k, "window_idx": idx, "timestamp": START + pd.to_timedelta(idx * 6, unit="h"), "day": day,
            "hour_block": block, "is_weekend": weekend, "archetype": name, "criticality": crit,
            "key_age_days": (rng.uniform(0, 80) + idx / WPD) % 90,
            "ops_count": ops, "decrypt_count": op_counts[:, 0], "encrypt_count": op_counts[:, 1],
            "genkey_count": op_counts[:, 2], "sign_count": op_counts[:, 3], "metadata_count": op_counts[:, 4],
            "failed_count": failed, "access_denied_count": denied, "throttled_count": throttled,
            "failed_ratio": np.where(ops > 0, failed / np.maximum(ops, 1), 0.0),
            "distinct_clients": clients, "unique_ips": ips, "new_ip_ratio": np.where(ops > 0, new_ip, 0.0),
            "new_client_flag": new_client, "geo_novel": geo, "bytes_mean_kb": np.where(ops > 0, bytes_kb, 0.0),
            "p95_latency_ms": np.where(ops > 0, lat_p95, 0.0),
            "is_attack": is_attack, "attack_type": a_type, "episode_id": episode, "stealth": stealth_col,
        }))
    df = pd.concat(frames, ignore_index=True)
    df["new_ip_flag"] = (df["new_ip_ratio"] > 0).astype(int)
    return df


if __name__ == "__main__":
    d = simulate()
    d.to_csv("data/key_usage_telemetry.csv", index=False)
    print(d.shape, f"attack share = {d.is_attack.mean():.3%}", f"episodes = {d.episode_id[d.episode_id >= 0].nunique()}")
