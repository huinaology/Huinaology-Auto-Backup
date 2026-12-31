// lib/moon.js - 달의 월령(지난 삭부터 지난 날 수)과 단계 이름. 서버·API 키 없이 계산한다.
// Meeus 천문계산(Astronomical Algorithms ch.49)의 삭(新月) 시각 공식으로 "지난 삭"과 "다음 삭"을 구해 그 사이 비율로 월령을 계산한다 (오차 약 1시간).
const RAD = Math.PI / 180;

function newMoonJD(k) {
    const T = k / 1236.85, E = 1 - 0.002516 * T - 0.0000074 * T * T;
    const M = (2.5534 + 29.10535670 * k - 0.0000014 * T * T) * RAD, Mp = (201.5643 + 385.81693528 * k + 0.0107582 * T * T) * RAD;
    const F = (160.7108 + 390.67050284 * k - 0.0016118 * T * T) * RAD, Om = (124.7746 - 1.56375588 * k + 0.0020672 * T * T) * RAD;
    return 2451550.09766 + 29.530588861 * k + 0.00015437 * T * T - 0.00000015 * T ** 3 + 0.00000000073 * T ** 4
        - 0.40720 * Math.sin(Mp) + 0.17241 * E * Math.sin(M) + 0.01608 * Math.sin(2 * Mp) + 0.01039 * Math.sin(2 * F) + 0.00739 * E * Math.sin(Mp - M)
        - 0.00514 * E * Math.sin(Mp + M) + 0.00208 * E * E * Math.sin(2 * M) - 0.00111 * Math.sin(Mp - 2 * F) - 0.00057 * Math.sin(Mp + 2 * F)
        + 0.00056 * E * Math.sin(2 * Mp + M) - 0.00042 * Math.sin(3 * Mp) + 0.00042 * E * Math.sin(M + 2 * F) + 0.00038 * E * Math.sin(M - 2 * F)
        - 0.00024 * E * Math.sin(2 * Mp - M) - 0.00017 * Math.sin(Om);
}

// [경계(주기 비율), 이름, 이모지] - 비율이 경계보다 작으면 해당 단계
const PHASES = [
    [0.03, '삭', '🌑'], [0.22, '초승달', '🌒'], [0.28, '상현달', '🌓'], [0.47, '차오르는 달', '🌔'],
    [0.53, '보름달', '🌕'], [0.72, '기우는 달', '🌖'], [0.78, '하현달', '🌗'], [0.97, '그믐달', '🌘'], [1.01, '삭', '🌑']
];

function moonInfo(date) {
    const jd = date.getTime() / 86400000 + 2440587.5;
    let k = Math.floor((jd - 2451550.09766) / 29.530588861) - 1;
    while (newMoonJD(k + 1) <= jd) k++;
    const last = newMoonJD(k), next = newMoonJD(k + 1), frac = (jd - last) / (next - last);
    const [, name, emoji] = PHASES.find(p => frac < p[0]);
    return { age: jd - last, frac, name, emoji, illum: Math.round((1 - Math.cos(2 * Math.PI * frac)) / 2 * 100) };
}

module.exports = { moonInfo };
