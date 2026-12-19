"""OpenRouter routes for the second paper replication, separate from legacy runs."""

# Route -> key in the paper's classifications. Keep dated releases pinned.
FREE_ROUTES = {
    "nvidia/nemotron-3-ultra-550b-a55b:free": "nemotron_ultra",
    "nvidia/nemotron-3.5-super-vl:free": "nemotron_35",
}
MUSE = "meta/muse-ember"
INKLING = "thinkingmachines/inkling-2-small"
FLASH = "deepseek/deepseek-v4.1-flash-1017"
PRO = "deepseek/deepseek-v4-pro-0813"
PAID_ROUTES = {
    INKLING: "inkling_2_small",
    MUSE: "muse_ember",
    FLASH: "deepseek_flash",
    PRO: "deepseek_pro",
}
ROUTES = FREE_ROUTES | PAID_ROUTES
# Maximum USD per million input and output tokens. Do not pay peak surcharges.
RATES = {INKLING: (0.15, 0.5), MUSE: (0.1, 0.5), FLASH: (0.1, 0.4), PRO: (0.80, 2.31)}
BUDGET = 2.0
FOLDER = "router_paper"
# AA-matched Flash run: same route and protocol, reasoning effort set to max (the setting AA
# measured) and output limits 32,768/8,192. A separate run with its own folder.
AA_FOLDER = "router_aa_flash"
AA_RUN_KEY = "router_deepseek_flash_max"
