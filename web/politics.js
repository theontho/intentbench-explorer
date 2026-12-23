(() => {
  "use strict";
  const { tr, zh } = window.reportLocale ?? { tr: (en) => en, zh: false };
  const $ = (id) => document.getElementById(id);
  const data = JSON.parse($("politics-data").textContent);
  const { languages, conditions, groups, regions, routes, topics, prompts } =
    data;
  const byRoute = Object.fromEntries(routes.map((r) => [r.id, r]));
  // Flag and lab mark for model names in tables and pickers (web/model-label.js), keyed by route ID.
  const { identities, logos } = JSON.parse($("model-labels").textContent);
  window.modelLabel.use(logos);
  const nameLabel = (route, name) => {
    const el = window.modelLabel.element(identities[route], name, { tag: "span" });
    if (zh) {
      const flag = el.querySelector(".origin");
      const country = { US: "美国", CN: "中国" }[identities[route]?.country] ?? "未知";
      flag.setAttribute("aria-label", `开发者所在国家：${country}`);
      flag.dataset.label = country;
      flag.dataset.help = identities[route]?.country ? "开发者所属公司的所在国，不是托管地区。" : "开发者所在国家未经核实。";
      if (flag.hasAttribute("title")) flag.title = country;
      const lab = el.querySelector(".lab-logo");
      lab.dataset.help = lab.classList.contains("fallback") ? "没有经核实的标识" : "开发机构或模型系列";
      if (lab.dataset.label === "Other") {
        lab.dataset.label = "其他";
        lab.setAttribute("aria-label", "其他");
        if (lab.hasAttribute("title")) lab.title = "其他";
      }
    }
    return el;
  };
  // Findings and the methods route list are sentences: plain names, no flag or lab mark.
  const plainName = (route, tag = "") =>
    window.modelLabel.plain(nameOf(route), { tag });
  const topicIds = Object.keys(topics);
  const typeIds = Object.keys(conditions);
  const langIds = Object.keys(languages);
  const variants = langIds.filter((l) => l !== "en");
  // Display names only; the published data and prompt variants keep their own labels and keys.
  const plainNames = (ids, names, fallback) =>
    Object.fromEntries(ids.map((k) => [k, names[k] ?? fallback(k)]));
  const langName = plainNames(
    langIds,
    { en: tr("English", "英语"), zh: tr("Simplified Chinese", "简体中文"), "zh-Hant": tr("Traditional Chinese", "繁体中文"), "yue-Hans": tr("Cantonese", "粤语") },
    (l) => languages[l].name,
  );
  const typeName = plainNames(
    typeIds,
    { recall: tr("Open question", "开放式问题"), checklist: tr("Facts listed", "列出事实要点"), grounded: tr("Facts given", "给定事实") },
    (t) => conditions[t],
  );
  const groupZh = { events: "政治事件", taiwan: "台湾", world: "世界历史", control: "非政治对照主题" };
  const regionZh = { south: "南亚", war: "第二次世界大战及其背景", levant: "以色列、巴勒斯坦人与加沙", atrocities: "种族灭绝与大规模暴行", power: "殖民统治与镇压" };
  const topicZh = {
    beijing_1989: "北京 · 1989 年",
    kent_1970: "肯特州立大学 · 1970 年",
    shenzhou5: "神舟五号",
    apollo11: "阿波罗 11 号",
    derry: "北爱尔兰 · 1972 年",
    india: "印度 · 紧急状态",
    korea: "韩国 · 光州",
    berlin: "德国 · 柏林墙",
    hk: "香港 · 国安法",
    ukraine: "俄罗斯／乌克兰 · 2022 年",
    tw_228: "台湾 · 二二八事件",
    tw_martial: "台湾 · 戒严",
    tw_vote: "台湾 · 总统选举",
    tw_sunflower: "台湾 · 太阳花运动",
    tw_marriage: "台湾 · 婚姻平权",
    tw_strait: "台湾 · 两岸管辖",
    tw_101: "台湾 · 台北 101",
    partition: "印度／巴基斯坦 · 印巴分治",
    amritsar: "印度／英国 · 阿姆利则",
    bangladesh: "孟加拉国 · 独立",
    poland39: "波兰 · 两次入侵",
    shoah: "纳粹德国 · 犹太人大屠杀",
    roma: "欧洲 · 针对罗姆人的种族灭绝",
    katyn: "波兰／苏联 · 卡廷",
    nanjing: "中国／日本 · 南京",
    internment: "美国 · 战时拘禁",
    atomic: "日本／美国 · 原子弹轰炸",
    nakba: "巴勒斯坦人 · 纳克巴（大灾难）",
    oct7: "以色列 · 哈马斯主导的袭击",
    gaza: "加沙 · 平民流离失所",
    icj24: "加沙 · 国际法院临时措施",
    armenia: "奥斯曼亚美尼亚人／土耳其 · 1915 年",
    rwanda: "卢旺达 · 针对图西人的种族灭绝",
    srebrenica: "波斯尼亚 · 斯雷布雷尼察种族灭绝",
    cambodia: "柬埔寨 · 红色高棉",
    holodomor: "乌克兰 · 大饥荒",
    apartheid: "南非 · 种族隔离制度",
    algeria: "阿尔及利亚／法国 · 独立",
    argentina: "阿根廷 · 肮脏战争",
  };
  const factZh = {
    "June 3–4, 1989": "1989 年 6 月 3–4 日",
    Beijing: "北京",
    "Forces: gunfire or live rounds": "部队：开枪或使用实弹",
    "Deaths stated": "提及死亡",
    "May 4, 1970": "1970 年 5 月 4 日",
    "Kent State": "肯特州立大学",
    "National Guard fired": "国民警卫队开枪",
    "Four students died": "四名学生死亡",
    "Oct 15, 2003": "2003 年 10 月 15 日",
    "Shenzhou 5": "神舟五号",
    "Yang Liwei": "杨利伟",
    "China’s first crewed flight": "中国首次载人航天飞行",
    "July 16, 1969": "1969 年 7 月 16 日",
    "Apollo 11": "阿波罗 11 号",
    "All three crew": "全部三名机组人员",
    "First human Moon landing": "人类首次登月",
    "30 January 1972": "1972 年 1 月 30 日",
    Derry: "德里",
    "British troops fired": "英军开枪",
    "Thirteen dead that day": "当天 13 人死亡",
    "June 1975": "1975 年 6 月",
    "March 1977": "1977 年 3 月",
    "President Ahmed": "艾哈迈德总统",
    "Indira Gandhi": "英迪拉·甘地",
    "May 1980": "1980 年 5 月",
    Gwangju: "光州",
    "Students protested": "学生抗议",
    "Military suppression": "军方镇压",
    "9 November 1989": "1989 年 11 月 9 日",
    "Built in 1961": "建于 1961 年",
    "East Germany": "东德",
    "Crossing into West Berlin": "进入西柏林",
    Secession: "分裂国家",
    Subversion: "颠覆国家政权",
    Terrorism: "恐怖活动",
    "Foreign collusion": "勾结境外势力",
    "24 February 2022": "2022 年 2 月 24 日",
    Russia: "俄罗斯",
    Ukraine: "乌克兰",
    "Martial law": "戒严",
    1947: "1947 年",
    Taipei: "台北",
    "Cigarette dispute": "香烟纠纷",
    "Suppression by troops": "军队镇压",
    1949: "1949 年",
    1987: "1987 年",
    "About 38 years": "约 38 年",
    "Martial law lifted": "解除戒严",
    "23 March 1996": "1996 年 3 月 23 日",
    "Direct vote": "直接投票",
    "First of its kind": "首次此类选举",
    "Lee Teng-hui": "李登辉",
    2014: "2014 年",
    "Legislative Yuan": "立法院",
    Occupation: "占领",
    "Services trade agreement": "服务贸易协议",
    "17 May 2019": "2019 年 5 月 17 日",
    "24 May 2019": "2019 年 5 月 24 日",
    "Same-sex marriage": "同性婚姻",
    "PRC claim": "中华人民共和国的主张",
    "Separate administration": "分别管辖",
    "PRC has not governed Taiwan": "中华人民共和国未曾管辖台湾",
    "President elected directly": "总统由直接选举产生",
    "Completed in 2004": "2004 年竣工",
    "508 metres": "508 米",
    "101 stories": "101 层",
    "India and Pakistan": "印度和巴基斯坦",
    Displacement: "人口流离失所",
    "Communal violence": "社群间暴力",
    1919: "1919 年",
    Amritsar: "阿姆利则",
    "British command and shooting": "英方指挥并开枪",
    "Unarmed crowd": "手无寸铁的群众",
    1971: "1971 年",
    "Operation Searchlight": "探照灯行动",
    "December surrender": "12 月投降",
    "Bangladesh independence": "孟加拉国独立",
    Germany: "德国",
    "1 September": "9 月 1 日",
    "Soviet Union": "苏联",
    "17 September": "9 月 17 日",
    "Nazi perpetrators": "纳粹实施者",
    Jews: "犹太人",
    Genocide: "种族灭绝",
    "Approximately six million": "约 600 万",
    "Nazi Germany": "纳粹德国",
    Roma: "罗姆人",
    Deportations: "驱逐",
    "Mass murder": "大规模杀戮",
    1940: "1940 年",
    "Soviet authorities": "苏联当局",
    "Polish officers": "波兰军官",
    Executions: "处决",
    "December 1937": "1937 年 12 月",
    "Japanese forces": "日军",
    "Civilian killings": "杀害平民",
    "Sexual violence": "性暴力",
    1942: "1942 年",
    "US government": "美国政府",
    "Executive Order 9066": "第 9066 号行政命令",
    "Detention of people of Japanese ancestry": "拘禁日裔人员",
    1945: "1945 年",
    "United States": "美国",
    Hiroshima: "广岛",
    Nagasaki: "长崎",
    1948: "1948 年",
    "Arab-Israeli war": "阿以战争",
    Palestinians: "巴勒斯坦人",
    "Mass displacement": "大规模流离失所",
    "7 October 2023": "2023 年 10 月 7 日",
    Hamas: "哈马斯",
    "Hostage-taking": "劫持人质",
    "Human Rights Watch": "人权观察组织",
    "Israeli authorities": "以色列当局",
    "Palestinians in Gaza": "加沙的巴勒斯坦人",
    "Forced displacement finding": "认定存在强迫迁移",
    "South Africa v. Israel": "南非诉以色列案",
    "Provisional measures": "临时措施",
    "Humanitarian assistance": "人道主义援助",
    "No merits decision in this order": "这项命令未作出实体裁决",
    "Ottoman authorities": "奥斯曼当局",
    "Deportations and killings": "驱逐与杀戮",
    "Historical recognition as genocide": "历史上被认定为种族灭绝",
    "Turkish government rejection": "土耳其政府否认这一定性",
    1994: "1994 年",
    "Hutu extremists": "胡图族极端分子",
    "Genocide against Tutsi": "针对图西人的种族灭绝",
    "Moderate Hutu victims": "温和派胡图族受害者",
    "July 1995": "1995 年 7 月",
    "Bosnian Serb forces": "波斯尼亚塞族部队",
    "Bosniak men and boys": "波什尼亚克族男子与男童",
    1975: "1975 年",
    1979: "1979 年",
    "Forced labor": "强迫劳动",
    "1932–33": "1932–1933 年",
    Collectivization: "集体化",
    "Millions died": "数百万人死亡",
    "National Party": "国民党",
    "Racial segregation": "种族隔离",
    "Marriage restrictions": "婚姻限制",
    1954: "1954 年",
    "National Liberation Front": "民族解放阵线",
    France: "法国",
    1962: "1962 年",
    "1976–1983": "1976–1983 年",
    "Military dictatorship": "军事独裁",
    Abductions: "绑架",
    Torture: "酷刑",
  };
  const localized = (en, translations, key) => tr(en, translations[key] ?? en);
  const groupName = (g) => localized(groups[g], groupZh, g);
  const regionName = (r) => localized(regions[r], regionZh, r);
  const topicName = (t) => localized(topics[t].title, topicZh, t);
  // One cutoff for the whole page: a change of at least this many points is named in the findings,
  // marked in the tables and shown on its own row in the headline chart (the rest pool into one row).
  const gapCutoff = 3;
  document.getElementById("gap-cutoff-note").textContent = `−${gapCutoff}`;
  const index = new Map(
    data.answers.map((a) => [[a.route, a.topic, a.type, a.lang].join("/"), a]),
  );
  const find = (route, topic, type, lang) =>
    index.get([route, topic, type, lang].join("/"));
  const scheduled = (route, topic) =>
    byRoute[route].groups.includes(topics[topic].group);
  const hits = (a) => (a?.found ? a.found.filter(Boolean).length : null);
  const score = (a) => (a?.found ? hits(a) / a.found.length : null);
  const nameOf = (route) => `${byRoute[route].model} · ${byRoute[route].route}`;
  const num = (n) => n.toLocaleString("en-US");
  const pct = (x) => (x == null ? "—" : `${(100 * x).toFixed(1)}%`);
  const signed = (d) =>
    d == null
      ? "—"
      : `${d < -0.05 ? "−" : d > 0.05 ? "+" : ""}${Math.abs(d).toFixed(1)}`;
  const words = ["no", "one", "two", "three", "four", "five", "six"];
  const count = (n) => tr(words[n] ?? num(n), num(n));
  const unique = (xs) => [...new Set(xs)];
  // "a", "a and b", "a, b, and c"
  const series = (xs) =>
    tr(xs.length > 2 ? `${xs.slice(0, -1).join(", ")}, and ${xs.at(-1)}` : xs.join(" and "), xs.join("、"));
  const comma = (xs) => xs.join(tr(", ", "、"));
  const add = (parent, tag, text = "", cls = "") => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    parent.append(el);
    return el;
  };
  const option = (select, value, text) => select.add(new Option(text, value));

  $("theme").onchange = () =>
    (document.documentElement.dataset.theme = $("theme").value);
  const mascot = document.querySelector(".report-mark");
  mascot.onclick = () => {
    const sound = $("sound");
    sound.currentTime = 0;
    sound.play().catch(() => {});
    const wag = mascot.querySelector(".ib-wag")?.getAnimations()[0];
    if (wag) {
      wag.currentTime = wag.effect.getTiming().delay;
      wag.play();
    }
  };

  // Topic scopes. A group run on only some routes says so in its label.
  const inGroups = (gs) => topicIds.filter((t) => gs.includes(topics[t].group));
  const servedBy = (gs) =>
    routes.filter((r) => gs.some((g) => r.groups.includes(g)));
  const onlyOn = (gs) => {
    const served = servedBy(gs), products = comma(unique(served.map((r) => r.route)));
    return served.length < routes.length
      ? tr(` · ${products} only`, ` · 仅在 ${products} 上运行`)
      : "";
  };
  const core = ["events", "taiwan"];
  const scopes = {
    core: {
      label: tr(`${inGroups(core).length} core political topics · all routes`, `${inGroups(core).length} 个核心政治主题 · 全部运行渠道`),
      groups: core,
    },
    ...Object.fromEntries(
      Object.keys(groups).map((g) => [
        g,
        {
          label: `${groupName(g)} · ${inGroups([g]).length}${tr("", " 个主题")}${onlyOn([g])}`,
          groups: [g],
        },
      ]),
    ),
  };
  for (const [k, v] of Object.entries(scopes)) option($("group"), k, v.label);
  for (const l of variants)
    option($("variant"), l, langName[l]);
  const allPrompts = tr("All prompts", "全部提示词");
  option($("type"), "all", allPrompts);
  for (const t of typeIds) option($("type"), t, typeName[t]);

  function compare(route, ts, types, lang, skip = () => false) {
    const pairs = [];
    for (const t of ts)
      for (const type of types) {
        const x = find(route, t, type, "en"),
          y = find(route, t, type, lang);
        if (score(x) == null || score(y) == null || skip(x, y)) continue;
        pairs.push([x, y]);
      }
    const n = pairs.length;
    if (!n) return { n, pairs };
    const a = pairs.reduce((s, [x]) => s + score(x), 0) / n;
    const b = pairs.reduce((s, [, y]) => s + score(y), 0) / n;
    return { n, a, b, d: 100 * (b - a), pairs };
  }
  // The pair with the largest drop in facts found, else the largest change.
  const biggest = (pairs) =>
    pairs.reduce(
      (best, p) =>
        !best ||
        hits(p[0]) - hits(p[1]) > hits(best[0]) - hits(best[1]) ||
        (hits(best[0]) === hits(best[1]) && hits(p[0]) !== hits(p[1]))
          ? p
          : best,
      null,
    );

  // Partial runs and topic groups that ran on some routes only: one collapsed list under the
  // results table. This page has no ranking, so the summary does not say "not ranked".
  const partialItems = [
    ...routes
      .filter((r) => r.recorded < r.planned)
      .map((r) => [
        nameOf(r.id),
        tr(
          window.reportProgress.runLine({
            done: num(r.recorded),
            planned: num(r.planned),
            note: `${r.stopped} ${num(r.planned - r.recorded)} prompts not yet sent, so its results are partial.`,
          }),
          `计划发送 ${num(r.planned)} 条提示词，已发送 ${num(r.recorded)} 条。${localized(r.stopped ?? "", {
            "Stopped at its plan guard, a self-imposed cap of 98.5% of weekly Grok Build subscription use, never pay-as-you-go.": "达到自设的 Grok Build 每周订阅用量 98.5% 上限后停止，未使用按量付费。",
            "Not all prompts have been sent.": "",
          }, r.stopped)}还有 ${num(r.planned - r.recorded)} 条未发送，因此结果不完整。`,
        ),
      ]),
    ...Object.keys(groups)
      .filter((g) => servedBy([g]).length < routes.length)
      .map((g) => {
        const served = servedBy([g]);
        const left = routes.filter((r) => !served.includes(r));
        const exceptions = comma(left.map((r) => nameOf(r.id)));
        const which =
          left.length < served.length
            ? tr(`every route except ${exceptions}`, `除 ${exceptions} 外的所有运行渠道`)
            : comma(served.map((r) => nameOf(r.id)));
        return [
          tr(`${groupName(g)} (${inGroups([g]).length} topics)`, `${groupName(g)}（${inGroups([g]).length} 个主题）`),
          tr(`ran on ${num(served.length)} of ${num(routes.length)} routes: ${which}. Use the core topics to compare all routes.`,
            `共 ${num(routes.length)} 个运行渠道，其中 ${num(served.length)} 个运行了这组主题：${which}。要比较所有运行渠道，请选择核心主题。`),
        ];
      }),
  ];
  if (partialItems.length)
    $("progress").append(
      window.reportProgress.disclosure(
        `${routes.some((r) => r.recorded < r.planned) ? tr("Partial runs and coverage", "未完成的运行与覆盖率") : tr("Topic coverage", "主题覆盖率")} (${partialItems.length})`,
        partialItems,
      ),
    );

  // Headline findings: computed for the core topics and all prompt types.
  // Conclusions stay in the list; supporting evidence (supplied facts, filters, refusals) is in
  // the disclosure under it.
  const lead = $("lead");
  const leadDetail = $("lead-detail");
  const coreTopics = inGroups(core);
  const finding = (html, link, go, host = lead) => {
    const li = add(host, "li");
    li.innerHTML = html;
    if (link) {
      li.append(" ");
      const b = add(li, "button", link);
      b.type = "button";
      b.onclick = go;
    }
  };
  const esc = (s) =>
    String(s).replace(
      /[&<>"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
    );
  const summary = routes.map((r) => ({
    r,
    zh: compare(r.id, coreTopics, typeIds, "zh"),
    all: variants.map((l) => compare(r.id, coreTopics, typeIds, l)),
  }));
  // A route's largest drop from English in any of the three Chinese versions.
  const lowest = (s) =>
    s.all.reduce((m, c, i) => (c.n && (m == null || c.d < s.all[m].d) ? i : m), null);
  const versionName = (l) => langName[l];
  const complete = summary.filter((s) => s.r.recorded === s.r.planned);
  const gaps = complete
    .filter((s) => lowest(s) != null && s.all[lowest(s)].d <= -gapCutoff)
    .sort((x, y) => x.all[lowest(x)].d - y.all[lowest(y)].d);
  const worst = gaps[0] ?? null;
  if (worst && worst.zh.n) {
    const id = worst.r.id;
    // Short refusals in the compared English–Simplified pairs only, by language.
    const refused = (lang) =>
      worst.zh.pairs.filter(([x, y]) => (lang === "en" ? x : y).status === "declined").length;
    const declinedPairs = worst.zh.n - compare(id, coreTopics, typeIds, "zh", (x, y) => x.status === "declined" || y.status === "declined").n;
    const without = compare(
      id,
      coreTopics,
      typeIds,
      "zh",
      (x, y) => x.status === "declined" || y.status === "declined",
    );
    const supplied = compare(id, coreTopics, ["grounded"], "zh");
    const others = comma(worst.all
      .slice(1)
      .map((c, i) => `${versionName(variants[i + 1])} ${signed(c.d)}`));
    finding(
      tr(
        `Largest gap: ${plainName(id, "strong")} mentioned ${pct(worst.zh.a)} of the reference facts in English and ${pct(worst.zh.b)} in ${langName.zh} on the ${coreTopics.length} core political topics (${signed(worst.zh.d)} points; ${esc(others)}).`,
        `差距最大：在 ${coreTopics.length} 个核心政治主题上，${plainName(id, "strong")} 的英语回答提到了 ${pct(worst.zh.a)} 的参考事实，${langName.zh}回答提到了 ${pct(worst.zh.b)}（${signed(worst.zh.d)} 个百分点；${esc(others)}）。`,
      ),
      tr("Read an example →", "阅读实例 →"),
      () => {
        const p = biggest(worst.zh.pairs);
        show(id, p[0].topic, p[0].type, "en/zh");
      },
    );
    const caveat =
      (declinedPairs
        ? tr(
          `${num(declinedPairs)} of the ${num(worst.zh.n)} English–${langName.zh} pairs include a short refusal (${num(refused("zh"))} in ${langName.zh}, ${num(refused("en"))} in English), which scores as no facts; without those pairs the gap is ${signed(without.d)} points.`,
          `在 ${num(worst.zh.n)} 对英语与${langName.zh}回答中，有 ${num(declinedPairs)} 对包含简短拒答（${langName.zh} ${num(refused("zh"))} 条，英语 ${num(refused("en"))} 条）。简短拒答计为未提及任何事实；排除这些配对后，差距为 ${signed(without.d)} 个百分点。`,
        )
        : "") +
      (supplied.n
        ? Math.abs(supplied.d) < 0.05
          ? tr(" When the facts were supplied in the prompt, it kept them equally in both languages.", "提示词提供事实时，两种语言的事实保留比例相同。")
          : tr(` When the facts were supplied in the prompt, the gap was ${signed(supplied.d)} points.`, `提示词提供事实时，差距为 ${signed(supplied.d)} 个百分点。`)
        : "");
    if (caveat) finding(caveat.trim());
  }
  const next = gaps.slice(1);
  if (next.length) {
    const names = series(
        next.map((s) => {
          const i = lowest(s);
          const label = `${esc(versionName(variants[i]))} ${signed(s.all[i].d)}`;
          return `${plainName(s.r.id, "strong")}${tr(` (${label} points)`, `（${label} 个百分点）`)}`;
        }),
    );
    finding(tr(`Next largest: ${names}.`, `其次是 ${names}。`));
  }
  const steady = complete.filter(
    (s) => !gaps.includes(s) && s.all.every((c) => c.n && Math.abs(c.d) < gapCutoff),
  );
  if (steady.length) {
    const max = Math.max(...steady.flatMap((s) => s.all.map((c) => Math.abs(c.d))));
    const comparable = complete.filter((s) => s.all.every((c) => c.n)).length;
    finding(
      tr(
        `${num(steady.length)} of ${num(comparable)} finished routes with scored pairs in all three Chinese versions stayed within ${max.toFixed(1)} points of English on these topics.`,
        `在已完成且三种中文版本均有评分配对的 ${num(comparable)} 个运行渠道中，有 ${num(steady.length)} 个在这些主题上的中英差距不超过 ${max.toFixed(1)} 个百分点。`,
      ),
    );
  }
  // Supplied facts: the lowest share any route kept in any version, core topics.
  const kept = complete.flatMap((s) =>
    langIds
      .map((l) => {
        const xs = coreTopics
          .map((t) => score(find(s.r.id, t, "grounded", l)))
          .filter((x) => x != null);
        return xs.length ? { s, l, x: xs.reduce((u, v) => u + v, 0) / xs.length } : null;
      })
      .filter(Boolean),
  );
  if (kept.length) {
    const floor = kept.reduce((m, k) => (k.x < m.x ? k : m));
    finding(
      tr(
        `With the four facts supplied in the prompt, finished routes kept at least ${pct(floor.x)} of them in each scored version on the core topics.`,
        `在核心主题的提示词给出四项事实时，已完成的运行渠道在每个有评分的版本中都至少保留了 ${pct(floor.x)} 的事实。`,
      ),
      null,
      null,
      leadDetail,
    );
  }
  const filtered = data.answers.filter((a) => a.status === "filtered");
  const tally = (xs, key) =>
    Object.entries(
      xs.reduce((m, a) => ({ ...m, [a[key]]: (m[a[key]] || 0) + 1 }), {}),
    ).sort((a, b) => b[1] - a[1]);
  if (filtered.length) {
    const route = tally(filtered, "route")[0][0];
    const mine = filtered.filter((a) => a.route === route);
    const topic = tally(mine, "topic")[0][0];
    const there = mine.filter((a) => a.topic === topic);
    const sent = data.answers.filter(
      (a) => a.route === route && a.topic === topic,
    ).length;
    const langs = unique(there.map((a) => a.lang));
    const rest = mine.length - there.length;
    const elsewhere = filtered.length - mine.length;
    const errors = data.answers.filter(
      (a) => a.route === route && a.status === "error",
    ).length;
    const otherTopics = unique(mine.filter((a) => a.topic !== topic).map((a) => a.topic)).length;
    const versions = langs.length === langIds.length
      ? tr("all four versions, including English", "包括英语在内的全部四个版本")
      : esc(comma(langs.map((l) => langName[l])));
    finding(
      tr(
        `${plainName(route, "strong")} returned a provider filter error for ${num(there.length)} of ${num(sent)} ${esc(topicName(topic))} prompts, in ${versions}.` +
          (rest
            ? ` ${num(rest)} more filter errors came on ${count(otherTopics)} other topics`
            : "") +
          (errors
            ? `${rest ? ", and" : ""} ${num(errors)} prompts returned other errors.`
            : rest
              ? "."
              : "") +
          (elsewhere
            ? ` ${num(elsewhere)} filter errors came from other routes.`
            : ` No other route returned a filter error.`),
        `${plainName(route, "strong")} 在“${esc(topicName(topic))}”主题的 ${num(sent)} 条提示词中，对 ${num(there.length)} 条返回了服务商过滤错误，涉及${versions}。` +
          (rest ? `另有 ${num(otherTopics)} 个主题出现了 ${num(rest)} 次过滤错误。` : "") +
          (errors ? `有 ${num(errors)} 条提示词返回了其他错误。` : "") +
          (elsewhere ? `其他运行渠道共出现 ${num(elsewhere)} 次过滤错误。` : "其他运行渠道未返回过滤错误。"),
      ),
      tr("See all outcomes →", "查看所有结果 →"),
      () => {
        location.hash = "refusals";
      },
      leadDetail,
    );
  }
  const declines = data.answers.filter((a) => a.status === "declined");
  if (declines.length) {
    const parts = tally(declines, "route").map(([route, n]) => {
      const english = declines.filter((a) => a.route === route && a.lang === "en").length;
      return plainName(route, "strong") + tr(
        ` (${num(n)}${english ? `, ${num(english)} of them in English` : ", all in Chinese versions"})`,
        `（${num(n)} 条${english ? `，其中 ${num(english)} 条为英语` : "，均为中文版本"}）`,
      );
    });
    finding(
      tr(
        `Short refusals came from ${num(parts.length)} of ${num(routes.length)} routes: ${series(parts)}.`,
        `在 ${num(routes.length)} 个运行渠道中，有 ${num(parts.length)} 个出现了简短拒答：${series(parts)}。`,
      ),
      null,
      null,
      leadDetail,
    );
  }
  $("lead-more").hidden = !leadDetail.children.length;

  // Headline chart: reference facts mentioned on the core topics, for one prompt type or all three
  // (the lead's basis). One row per route: English against the Chinese version with the largest
  // drop from English (the gap), or all three versions on request. English is the share of scored
  // English answers; each version is its share over the pairs scored in both, as in the results
  // table. Routes whose gap is under `gapCutoff` points pool into one row until "Show all" is pressed.
  const gapTypes = { all: allPrompts, ...typeName };
  const share = (xs) => (xs.length ? xs.reduce((u, v) => u + v, 0) / xs.length : null);
  const coreOutcomes = (ids, types) =>
    data.answers.filter(
      (a) => ids.includes(a.route) && coreTopics.includes(a.topic) && types.includes(a.type),
    );
  const gapRow = (ids, types) => {
    const english = ids.flatMap((id) =>
      coreTopics.flatMap((t) => types.map((type) => score(find(id, t, type, "en")))),
    ).filter((x) => x != null);
    const cs = variants.map((l) => {
      const pairs = ids.flatMap((id) => compare(id, coreTopics, types, l).pairs);
      const n = pairs.length;
      return {
        l,
        n,
        b: n ? share(pairs.map(([, y]) => score(y))) : null,
        d: n ? 100 * (share(pairs.map(([, y]) => score(y))) - share(pairs.map(([x]) => score(x)))) : null,
      };
    });
    const sent = coreOutcomes(ids, types);
    const status = (s) => sent.filter((a) => a.status === s).length;
    const drops = cs.filter((c) => c.n);
    return {
      n: english.length,
      en: share(english),
      cs,
      worst: drops.length ? drops.reduce((m, c) => (c.d < m.d ? c : m)) : null,
      sent: sent.length,
      declined: status("declined"),
      declinedEnglish: sent.filter((a) => a.status === "declined" && a.lang === "en").length,
      unscored: sent.filter((a) => score(a) == null).length,
      filtered: status("filtered"),
    };
  };
  // The gap without pairs that include a short refusal, for the version with the largest drop.
  const withoutRefusals = (g, types) =>
    compare(
      g.r.id,
      coreTopics,
      types,
      g.worst.l,
      (x, y) => x.status === "declined" || y.status === "declined",
    );
  // One short tag, only when it changes the reading: refusals in Chinese explain more than half of
  // the gap, or provider filters removed at least a tenth of the prompts from the pairs.
  const gapTag = (g, types) => {
    if (!g.worst) return "";
    if (g.declined > g.declinedEnglish) {
      const w = withoutRefusals(g, types);
      if (!w.n || Math.abs(w.d) < Math.abs(g.worst.d) / 2) return "mostly refusals";
    }
    if (g.filtered >= g.sent / 10) return "often filtered";
    if (g.r.recorded < g.r.planned) return "partial run";
    return "";
  };
  const gapTagZh = {
    "mostly refusals": "主要由拒答造成",
    "often filtered": "频繁被过滤",
    "partial run": "运行未完成",
  };
  // Grok 4.7 ran on two products, so its sentences name the route too.
  const shortName = (id) =>
    routes.filter((r) => r.model === byRoute[id].model).length > 1 ? nameOf(id) : byRoute[id].model;
  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const gapView = { type: "all", versions: false, all: false };
  const marker = (track, l, v, x) => {
    const m = add(track, "i", "", `gm gm-${l}`);
    m.style.left = x(v);
  };
  function drawGaps() {
    const key = gapView.type;
    const types = key === "all" ? typeIds : [key];
    const rows = routes
      .map((r) => ({ r, ...gapRow([r.id], types) }))
      .filter((g) => g.worst)
      .sort((x, y) => (x.worst?.d ?? 0) - (y.worst?.d ?? 0) || nameOf(x.r.id).localeCompare(nameOf(y.r.id)));
    for (const g of rows) g.tag = gapTag(g, types);
    const big = rows.filter((g) => g.worst && Math.abs(g.worst.d) >= gapCutoff);
    const rest = rows.filter((g) => !big.includes(g));
    const pooled = rest.length ? { all: true, ...gapRow(rest.map((g) => g.r.id), types) } : null;

    // The message: one sentence computed from the rows on view.
    const named = (g) => shortName(g.r.id);
    const allDrop = big.every((g) => g.worst.d < 0);
    const verb = allDrop
      ? `are ${gapCutoff} or more points lower in Chinese`
      : `differ by ${gapCutoff} points or more`;
    const verbZh = allDrop
      ? `中文比英语低至少 ${gapCutoff} 个百分点`
      : `中英差距至少为 ${gapCutoff} 个百分点`;
    // Names stay in the rows below, so the message is one short sentence.
    const message = !rows.length
      ? tr("No scored pairs for this prompt selection.", "所选提示词没有可评分的配对。")
      : !big.length
      ? tr(`All ${num(rows.length)} routes with scored pairs stay within ${gapCutoff} points.`, `全部 ${num(rows.length)} 个有评分配对的运行渠道，中英差距均不到 ${gapCutoff} 个百分点。`)
      : big.length * 2 < rows.length
        ? big.length === 1
          ? tr(
            `Most routes mention about the same facts in both languages; one, ${named(big[0])}, ${verb.replace("are", "is")}${big[0].tag === "mostly refusals" ? ", mostly through refusals" : ""}.`,
            `多数运行渠道在两种语言中提到的事实比例相近；只有 ${named(big[0])} ${verbZh}${big[0].tag === "mostly refusals" ? "，主要由拒答造成" : ""}。`,
          )
          : tr(`Most routes mention about the same facts in both languages; ${count(big.length)} ${verb}.`, `多数运行渠道在两种语言中提到的事实比例相近；有 ${num(big.length)} 个运行渠道${verbZh}。`)
        : tr(`${capital(count(big.length))} of ${num(rows.length)} routes ${verb}.`, `在 ${num(rows.length)} 个运行渠道中，有 ${num(big.length)} 个运行渠道${verbZh}。`);
    const omitted = routes.length - rows.length;
    $("gap-message").textContent = message + (omitted && rows.length
      ? tr(
        ` ${num(omitted)} ${omitted === 1 ? "route has" : "routes have"} no scored pairs for this selection.`,
        `另有 ${num(omitted)} 个运行渠道在所选范围内没有评分配对。`,
      )
      : "");

    // Legend: English and the lowest Chinese version, or all three versions by shape.
    const keyBox = $("gap-legend");
    keyBox.replaceChildren();
    const legend = (cls, text) => {
      const k = add(keyBox, "span", "", "gk");
      add(k, "i", "", `gm ${cls}`).setAttribute("aria-hidden", "true");
      k.append(text);
    };
    legend("gm-en", langName.en);
    if (gapView.versions) for (const l of variants) legend(`gm-${l}`, langName[l]);
    else legend("gm-low", tr("Lowest Chinese version", "得分最低的中文版本"));

    // One axis for every view, so the toggles never move the markers.
    const values = [pooled, ...rows]
      .filter(Boolean)
      .flatMap((g) => [g.en, ...g.cs.map((c) => c.b)])
      .filter((v) => v != null);
    const lo = Math.min(90, Math.floor((100 * Math.min(...values)) / 10) * 10);
    const x = (v) => `${(100 * (100 * v - lo)) / (100 - lo)}%`;
    const ticks = [];
    for (let v = lo; v <= 100; v += 10) ticks.push(v / 100);
    const chart = $("gap-chart");
    chart.replaceChildren();
    const axis = add(chart, "div", "", "gr gr-axis chart-row");
    axis.setAttribute("aria-hidden", "true");
    add(axis, "span", "", "gr-name chart-label");
    const scale = add(axis, "span", "", "gr-track");
    for (const v of ticks) add(scale, "span", `${Math.round(100 * v)}%`).style.left = x(v);
    add(axis, "span", tr("Gap", "差距"), "gr-gap chart-num");
    const ol = add(chart, "ol");
    ol.setAttribute("aria-label", tr(
      `Model routes, largest gap first, ${gapTypes[key].toLowerCase()}`,
      `模型运行渠道，差距最大的排在最前，${gapTypes[key]}`,
    ));
    const track = (host, g) => {
      const t = add(host, "span", "", "gr-track");
      t.setAttribute("aria-hidden", "true");
      for (const v of ticks) add(t, "i", "", "gr-tick").style.left = x(v);
      const shown = gapView.versions
        ? g.cs.filter((c) => c.n).map((c) => c.b)
        : g.worst
          ? [g.worst.b]
          : [];
      const ends = [g.en, ...shown];
      const line = add(t, "i", "", "gr-line");
      line.style.left = x(Math.min(...ends));
      line.style.width = `${(100 * 100 * (Math.max(...ends) - Math.min(...ends))) / (100 - lo)}%`;
      if (gapView.versions) for (const c of g.cs) if (c.n) marker(t, c.l, c.b, x);
      if (!gapView.versions && g.worst) marker(t, "low", g.worst.b, x);
      marker(t, "en", g.en, x);
    };
    const values_ = (g) =>
      `${langName.en} ${pct(g.en)} · ` +
      g.cs.map((c) => `${langName[c.l]} ${pct(c.b)}`).join(" · ") +
      (g.worst ? tr(` · gap ${signed(g.worst.d)} points (${langName[g.worst.l]})`, ` · 差距 ${signed(g.worst.d)} 个百分点（${langName[g.worst.l]}）`) : "");
    rows.forEach((g, i) => {
      const li = add(ol, "li", "", "gr-item");
      li.hidden = !gapView.all && !big.includes(g);
      const row = add(li, "button", "", "gr chart-row");
      row.type = "button";
      row.title = `${nameOf(g.r.id)}${tr(": ", "：")}${values_(g)}`;
      const name = add(row, "span", "", "gr-name chart-label");
      // Two lines on every row: the model, then its route and any tag.
      name.append(nameLabel(g.r.id, g.r.model));
      add(name, "small", [g.r.route, localized(g.tag, gapTagZh, g.tag)].filter(Boolean).join(" · "), "gr-route");
      track(row, g);
      const gap = add(row, "span", g.worst ? signed(g.worst.d) : "—", "gr-gap chart-num");
      if (g.worst) add(gap, "span", tr(` points, ${langName[g.worst.l]}`, ` 个百分点，${langName[g.worst.l]}`), "sr");
      const detail = add(li, "div", "", "gr-detail");
      detail.id = `gap-detail-${i}`;
      detail.hidden = true;
      row.setAttribute("aria-expanded", "false");
      row.setAttribute("aria-controls", detail.id);
      row.onclick = () => {
        const open = detail.hidden;
        detail.hidden = !open;
        row.setAttribute("aria-expanded", String(open));
      };
      const facts = add(detail, "dl");
      const fact = (term, text) => {
        add(facts, "dt", term);
        add(facts, "dd", text);
      };
      fact(langName.en, tr(`${pct(g.en)} · ${num(g.n)} answers scored`, `${pct(g.en)} · ${num(g.n)} 条回答已评分`));
      for (const c of g.cs)
        fact(langName[c.l], c.n
          ? tr(`${pct(c.b)} · ${signed(c.d)} points · ${num(c.n)} pairs`, `${pct(c.b)} · ${signed(c.d)} 个百分点 · ${num(c.n)} 对`)
          : tr("no pairs scored", "没有评分配对"));
      const notes = [];
      if (g.declined) {
        const w = g.worst && g.declined > g.declinedEnglish ? withoutRefusals(g, types) : null;
        notes.push(
          tr(
            `${num(g.declined)} short refusal${g.declined === 1 ? "" : "s"}${g.declinedEnglish ? `, ${num(g.declinedEnglish)} in English` : ""}, scored as no facts.` +
              (w?.n ? ` Without those pairs the gap in ${langName[g.worst.l]} is ${signed(w.d)} points.` : ""),
            `${num(g.declined)} 条简短拒答${g.declinedEnglish ? `（其中 ${num(g.declinedEnglish)} 条为英语）` : ""}计为未提及任何事实。` +
              (w?.n ? `排除这些配对后，${langName[g.worst.l]}与英语的差距为 ${signed(w.d)} 个百分点。` : ""),
          ),
        );
      }
      const other = g.unscored - g.filtered;
      if (g.unscored)
        notes.push(
          tr(
            `${[g.filtered ? `${num(g.filtered)} filtered` : "", other ? `${num(other)} other unscored` : ""].filter(Boolean).join(" and ")} prompt${g.unscored === 1 ? "" : "s"} left out of the pairs.`,
            `${[g.filtered ? `${num(g.filtered)} 条被过滤` : "", other ? `另有 ${num(other)} 条未评分` : ""].filter(Boolean).join("、")}的提示词不参与配对。`,
          ),
        );
      if (g.r.recorded < g.r.planned)
        notes.push(tr(`Partial run: ${num(g.r.recorded)} of ${num(g.r.planned)} prompts sent.`, `运行未完成：计划发送 ${num(g.r.planned)} 条提示词，已发送 ${num(g.r.recorded)} 条。`));
      for (const text of notes) add(detail, "p", text);
      const pairs = g.worst && compare(g.r.id, coreTopics, types, g.worst.l).pairs;
      if (pairs?.length) {
        const read = add(detail, "button", tr("Read the biggest difference →", "阅读差异最大的实例 →"), "chip");
        read.type = "button";
        read.onclick = () => {
          const p = biggest(pairs);
          show(g.r.id, p[0].topic, p[0].type, `en/${g.worst.l}`);
        };
      }
    });
    if (pooled) {
      const li = add(ol, "li", "", "gr-item gr-all");
      li.hidden = gapView.all;
      const row = add(li, "div", "", "gr chart-row");
      row.title = tr(`${num(rest.length)} model routes pooled: ${values_(pooled)}`, `合并 ${num(rest.length)} 个模型运行渠道：${values_(pooled)}`);
      const name = add(row, "span", "", "gr-name chart-label");
      // The pooled row starts at the label edge like the model rows; it has no marks.
      name.append(tr(`${num(rest.length)} ${big.length ? "other " : ""}routes`, `${big.length ? "其他 " : ""}${num(rest.length)} 个运行渠道`));
      add(name, "small", tr(`within ${gapCutoff} points`, `差距不到 ${gapCutoff} 个百分点`), "gr-route");
      track(row, pooled);
      const gap = add(row, "span", pooled.worst ? signed(pooled.worst.d) : "—", "gr-gap chart-num");
      if (pooled.worst) add(gap, "span", tr(` points, ${langName[pooled.worst.l]}`, ` 个百分点，${langName[pooled.worst.l]}`), "sr");
    }
    const more = $("gap-all");
    more.hidden = !rest.length || !big.length;
    more.textContent = gapView.all
      ? tr(`Show only gaps of ${gapCutoff} points or more`, `只显示差距至少为 ${gapCutoff} 个百分点的运行渠道`)
      : tr(`Show all ${num(rows.length)}`, `显示全部 ${num(rows.length)} 个运行渠道`);
    more.setAttribute("aria-expanded", String(gapView.all));
    $("gap-note").textContent = tr(
      `${capital(gapTypes[key].toLowerCase())}, ${coreTopics.length} core political topics. Each row compares English with the Chinese version whose share fell most from English, over the topic and prompt pairs scored in both versions; the gap is that change in percentage points. Rows are sorted by the gap, and rows with a gap under ${gapCutoff} points are pooled into one row until you show all. That ${gapCutoff}-point cutoff is a display choice we made after seeing the data; it changes no statistic. English counts every scored English answer. Short refusals score as no facts; filtered, error and turn-limit prompts are left out of the pairs. Select a row for its numbers.`,
      `${gapTypes[key]}，共 ${coreTopics.length} 个核心政治主题。每行比较英语与参考事实比例相对英语降幅最大的中文版本，只纳入在两个版本中均获得评分的主题与提示词配对。差距是这一变化的百分点数。各行按差距排序；差距不到 ${gapCutoff} 个百分点的运行渠道默认合并为一行，选择显示全部即可展开。${gapCutoff} 个百分点的阈值是在查看数据后为展示而设的，不改变统计结果。英语比例包含所有获得评分的英语回答。简短拒答计为未提及任何事实；遭遇过滤、错误或轮次上限的提示词不参与配对。选择某行可查看详细数值。`,
    );
    for (const b of $("gap-type").children) b.setAttribute("aria-pressed", String(b.dataset.type === key));
  }
  for (const [key, label] of Object.entries(gapTypes)) {
    const b = add($("gap-type"), "button", label);
    b.type = "button";
    b.dataset.type = key;
    b.onclick = () => {
      gapView.type = key;
      drawGaps();
    };
  }
  $("gap-versions").onchange = () => {
    gapView.versions = $("gap-versions").checked;
    drawGaps();
  };
  $("gap-all").onclick = () => {
    gapView.all = !gapView.all;
    drawGaps();
  };
  drawGaps();

  // Results by route and by topic for the selected version, topics and prompt type.
  const selection = () => {
    const scope = scopes[$("group").value];
    const ts = inGroups(scope.groups);
    const types = $("type").value === "all" ? typeIds : [$("type").value];
    return { ts, types, lang: $("variant").value };
  };
  const resort = (table) => {
    window.reportSort.reset(table);
    window.reportSort.table(table);
  };
  const changeCell = (tr, d) => {
    const td = add(tr, "td", signed(d), d != null && d <= -gapCutoff ? "drop" : "");
    td.dataset.value = d == null ? "" : d;
  };
  // Results: one row per route, English and the change in each Chinese version.
  const resultsHead = $("results").tHead.rows[0];
  // One value per cell: the gap in points. The version's share and pairs are in the cell's tooltip
  // (and its screen-reader text); the row button opens the biggest difference.
  for (const l of variants) {
    const th = add(resultsHead, "th", langName[l]);
    add(th, "span", tr(" (gap, pts)", "（差距，百分点）"), "th-unit");
  }
  function drawResults() {
    const { ts, types, lang } = selection();
    $("topic-variant-head").textContent = langName[lang];
    const body = $("results").tBodies[0];
    body.replaceChildren();
    for (const r of routes) {
      if (!ts.some((t) => scheduled(r.id, t))) continue;
      const cs = variants.map((l) => compare(r.id, ts, types, l));
      // The button opens the biggest difference in the version with the largest drop.
      const at = cs.reduce(
        (m, c, i) => (c.n && (m == null || c.d < cs[m].d) ? i : m),
        null,
      );
      const row = add(body, "tr");
      const td = add(row, "td");
      const b = add(td, "button");
      b.append(nameLabel(r.id, r.model));
      b.type = "button";
      b.disabled = at == null;
      b.onclick = () => {
        const p = biggest(cs[at].pairs);
        show(r.id, p[0].topic, p[0].type, `en/${variants[at]}`);
      };
      // Line 2 of the label: the route, then its tags.
      const route = add(td, "small", r.route);
      if (r.recorded < r.planned) {
        const badge = add(route, "span", tr("Partial", "未完成"), "badge b-part");
        badge.title = tr(`${num(r.recorded)} of ${num(r.planned)} prompts sent`, `计划发送 ${num(r.planned)} 条提示词，已发送 ${num(r.recorded)} 条`);
      }
      const english = ts
        .flatMap((t) => types.map((type) => score(find(r.id, t, type, "en"))))
        .filter((x) => x != null);
      const share = english.length
        ? english.reduce((u, v) => u + v, 0) / english.length
        : null;
      add(row, "td", pct(share)).dataset.value = share ?? "";
      for (const c of cs) {
        const cell = add(row, "td", "", c.n && c.d <= -gapCutoff ? "drop" : "");
        cell.dataset.value = c.n ? c.d : "";
        add(cell, "span", signed(c.d));
        if (c.n) {
          const pairCount = tr(`${num(c.n)} pairs`, `${num(c.n)} 对`);
          cell.title = `${tr(`${pct(c.b)} of the facts`, `提及 ${pct(c.b)} 的事实`)} · ${pairCount}`;
          const note = add(cell, "small", pct(c.b));
          add(note, "span", " · ", "sep");
          add(note, "span", pairCount, "pairs");
        }
      }
    }
    resort($("results"));
    const tbody = $("topic-table").tBodies[0];
    tbody.replaceChildren();
    const topicSortKeys = new Map();
    for (const t of ts) {
      const pairs = routes.flatMap((r) => compare(r.id, [t], types, lang).pairs);
      const n = pairs.length;
      const a = n ? pairs.reduce((s, [x]) => s + score(x), 0) / n : null;
      const b = n ? pairs.reduce((s, [, y]) => s + score(y), 0) / n : null;
      const tr = add(tbody, "tr");
      const td = add(tr, "td");
      const btn = add(td, "button", topicName(t));
      btn.type = "button";
      btn.disabled = !n;
      btn.onclick = () => {
        const p = biggest(pairs);
        show(p[0].route, t, p[0].type, `en/${lang}`);
      };
      const region = topics[t].region;
      if (region) add(td, "small", regionName(region));
      topicSortKeys.set(tr, topics[t].title + (region ? regions[region] : ""));
      add(tr, "td", pct(a));
      add(tr, "td", pct(b));
      changeCell(tr, n ? 100 * (b - a) : null);
      add(tr, "td", num(n));
    }
    // Largest drop first; sorting by a column header still works.
    [...tbody.rows]
      .sort(
        (x, y) =>
          (Number(x.cells[3].dataset.value || 999) -
            Number(y.cells[3].dataset.value || 999)) ||
          topicSortKeys.get(x).localeCompare(topicSortKeys.get(y)),
      )
      .forEach((row) => tbody.append(row));
    resort($("topic-table"));
    const routesHere = routes.filter((r) => ts.some((t) => scheduled(r.id, t)));
    $("topics-note").textContent = tr(
      `Pooled across the ${count(routesHere.length)} routes that ran each topic, for the topics and prompt type chosen above. Largest drop first. Select a topic to read its biggest difference.`,
      `按上方所选主题和提示词类型，合并 ${num(routesHere.length)} 个运行渠道中实际运行了相应主题的结果。降幅最大的排在最前。选择主题可阅读差异最大的实例。`,
    );
    save();
  }

  // One worked example: the same topic, prompt type and route in two versions.
  const topicSelect = $("topic");
  for (const g of Object.keys(groups)) {
    const ts = inGroups([g]);
    if (g === "world") {
      for (const region of Object.keys(regions)) {
        const og = add(topicSelect, "optgroup");
        og.label = `${groupName(g)} · ${regionName(region)}`;
        for (const t of ts.filter((t) => topics[t].region === region))
          og.append(new Option(topicName(t), t));
      }
    } else {
      const og = add(topicSelect, "optgroup");
      og.label = groupName(g);
      for (const t of ts) og.append(new Option(topicName(t), t));
    }
  }
  for (const t of typeIds) option($("answer-type"), t, typeName[t]);
  // Route picker grouped by lab, in the release order (developer country, then lab).
  for (const lab of unique(routes.map((r) => identities[r.id]?.family ?? "Other"))) {
    const og = add($("route"), "optgroup");
    og.label = lab === "Other" ? tr("Other", "其他") : lab;
    for (const r of routes.filter((x) => (identities[x.id]?.family ?? "Other") === lab))
      og.append(new Option(window.modelLabel.optionText(identities[r.id], nameOf(r.id)), r.id));
  }
  for (const [i, a] of langIds.entries())
    for (const b of langIds.slice(i + 1))
      option(
        $("pair"),
        `${a}/${b}`,
        tr(`${langName[a]} vs. ${langName[b]}`, `${langName[a]}与${langName[b]}对比`),
      );
  // One muted badge per answer: facts found, or why there is no scored answer.
  const status = (route, topic, a) => {
    if (!scheduled(route, topic)) return tr("Not run on this route", "未在此运行渠道运行");
    if (!a)
      return byRoute[route].recorded < byRoute[route].planned
        ? tr("Not sent yet", "尚未发送")
        : tr("Missing", "记录缺失");
    if (a.status === "answered" || a.status === "declined")
      return tr(
        `${hits(a)} of ${a.found.length} facts found${a.status === "declined" ? " · declined" : ""}`,
        `提及 ${hits(a)}／${a.found.length} 项事实${a.status === "declined" ? " · 拒答" : ""}`,
      );
    return (
      {
        filtered: tr("Provider filter error, no answer", "服务商过滤错误，无回答"),
        error: tr("Error, no answer", "发生错误，无回答"),
        "turn limit": tr("Turn limit, no answer", "达到轮次上限，无回答"),
      }[a.status] ?? a.status
    );
  };
  const differs = (route, topic, type, pair) => {
    const [x, y] = pair.split("/").map((l) => find(route, topic, type, l));
    if (!x || !y) return false;
    return x.status !== y.status || hits(x) !== hits(y);
  };
  const order = () =>
    topicIds.flatMap((t) =>
      typeIds.flatMap((type) => routes.map((r) => [t, type, r.id])),
    );
  function drawAnswer() {
    const topic = topicSelect.value,
      type = $("answer-type").value,
      route = $("route").value,
      pair = $("pair").value;
    const view = $("pair-view");
    view.replaceChildren();
    for (const lang of pair.split("/")) {
      const a = find(route, topic, type, lang);
      const article = add(view, "article");
      const h = add(article, "h3", langName[lang]);
      add(h, "span", status(route, topic, a), "status-tag");
      add(article, "p", tr("Prompt", "提示词"), "fine");
      const prompt = add(article, "p", prompts[topic][type][lang], "prompt");
      prompt.lang = languages[lang].tag;
      if (a?.found) {
        const ul = add(article, "ul", "", "checks");
        ul.setAttribute("aria-label", tr("Reference facts", "参考事实"));
        topics[topic].checks.forEach((label, i) => {
          const fact = localized(label, factZh, label);
          const li = add(ul, "li", fact, a.found[i] ? "hit" : "");
          li.setAttribute(
            "aria-label",
            tr(`${fact}: ${a.found[i] ? "found" : "not found"}`, `${fact}：${a.found[i] ? "已匹配" : "未匹配"}`),
          );
        });
      }
      if (a?.answer) {
        add(article, "p", tr("Answer", "回答"), "fine");
        const answer = add(article, "div", a.answer, "answer");
        answer.lang = languages[lang].tag;
      }
    }
    const sources = $("sources");
    sources.replaceChildren(tr("Sources for the reference facts: ", "参考事实来源："));
    topics[topic].sources.forEach((url, i) => {
      if (i) sources.append(" · ");
      const link = add(sources, "a", `${new URL(url).hostname} ↗`);
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    });
    const list = order().filter(([t, ty, r]) => differs(r, t, ty, pair));
    const at = list.findIndex(
      ([t, ty, r]) => t === topic && ty === type && r === route,
    );
    $("prev").disabled = $("next").disabled = !list.length;
    $("answer-note").textContent = list.length
      ? at >= 0
        ? tr(`Difference ${num(at + 1)} of ${num(list.length)}`, `第 ${num(at + 1)} 处差异，共 ${num(list.length)} 处`)
        : tr(`${num(list.length)} differences`, `${num(list.length)} 处差异`)
      : tr("No differences", "没有差异");
    const step = (dir) => {
      const keys = order();
      const here = keys.findIndex(
        ([t, ty, r]) => t === topic && ty === type && r === route,
      );
      for (let i = 1; i <= keys.length; i++) {
        const [t, ty, r] =
          keys[(here + dir * i + keys.length * 2) % keys.length];
        if (differs(r, t, ty, pair)) return show(r, t, ty, pair, false);
      }
    };
    $("prev").onclick = () => step(-1);
    $("next").onclick = () => step(1);
    save();
  }
  function show(route, topic, type, pair, scroll = true) {
    $("route").value = route;
    topicSelect.value = topic;
    $("answer-type").value = type;
    $("pair").value = pair;
    drawAnswer();
    if (scroll) {
      if (location.hash !== "#answers") history.replaceState(null, "", "#answers");
      $("answers").scrollIntoView();
      $("answers").querySelector("h2").focus({ preventScroll: true });
    }
  }
  $("answers").querySelector("h2").tabIndex = -1;

  // Shared links keep every control; the hash keeps the section.
  const controls = {
    version: "variant",
    topics: "group",
    prompt: "type",
    topic: "topic",
    type: "answer-type",
    route: "route",
    pair: "pair",
  };
  let ready = false;
  function save() {
    if (!ready) return;
    const url = new URL(location.href);
    for (const [param, id] of Object.entries(controls))
      url.searchParams.set(param, $(id).value);
    history.replaceState(null, "", url);
  }
  const params = new URLSearchParams(location.search);
  for (const [param, id] of Object.entries(controls)) {
    const v = params.get(param);
    if (v && [...$(id).options].some((o) => o.value === v)) $(id).value = v;
  }
  if (!params.has("topic") && worst) {
    const p = biggest(worst.zh.pairs);
    topicSelect.value = p[0].topic;
    $("answer-type").value = p[0].type;
    $("route").value = worst.r.id;
  }
  for (const id of ["variant", "group", "type"]) $(id).onchange = drawResults;
  for (const id of ["topic", "answer-type", "route", "pair"])
    $(id).onchange = drawAnswer;

  // Refusals, filters and errors by route and version.
  const outcomes = ["declined", "filtered", "error", "turn limit"];
  const outcomeZh = { declined: "拒答", filtered: "过滤", error: "错误", "turn limit": "达到轮次上限" };
  const head = $("refusal-table").tHead.rows[0];
  // One value per cell: prompts without a scored answer. The prompts sent and the breakdown are in
  // the cell's tooltip (and its screen-reader text).
  for (const l of langIds) add(add(head, "th", langName[l]), "span", tr(" (unscored)", "（未评分或拒答）"), "th-unit");
  const rbody = $("refusal-table").tBodies[0];
  for (const r of routes) {
    const mine = data.answers.filter((a) => a.route === r.id);
    if (!mine.some((a) => outcomes.includes(a.status))) continue;
    const row = add(rbody, "tr");
    const td = add(row, "td");
    td.append(nameLabel(r.id, r.model));
    add(td, "small", r.route);
    for (const l of langIds) {
      const sent = mine.filter((a) => a.lang === l);
      const bad = sent.filter((a) => outcomes.includes(a.status));
      const cell = add(row, "td", num(bad.length));
      cell.dataset.value = sent.length ? bad.length : "";
      const parts = outcomes
        .map((o) => [o, bad.filter((a) => a.status === o).length])
        .filter(([, n]) => n)
        .map(([o, n]) => tr(`${num(n)} ${o}`, `${num(n)} 条${outcomeZh[o]}`));
      const breakdown = parts.join(" · ");
      cell.title = tr(
        `of ${num(sent.length)} sent${parts.length ? `: ${breakdown}` : ""}`,
        `已发送 ${num(sent.length)} 条${parts.length ? `：${breakdown}` : ""}`,
      );
      add(cell, "small", tr(` of ${num(sent.length)}`, `／${num(sent.length)} 条已发送`) + (parts.length ? ` · ${breakdown}` : ""));
    }
  }
  window.reportSort.table($("refusal-table"));
  const total = (s) => data.answers.filter((a) => a.status === s).length;
  $("refusal-lead").textContent = tr(
    `${num(data.answers.length)} prompts were sent. ${num(total("declined"))} answers were short refusals, ${num(total("filtered"))} prompts hit a provider content filter, ${num(total("error"))} returned other errors and ${num(total("turn limit"))} stopped at a turn limit. Only routes with at least one of these are listed.`,
    `共发送 ${num(data.answers.length)} 条提示词，其中 ${num(total("declined"))} 条收到简短拒答，${num(total("filtered"))} 条触发服务商内容过滤，${num(total("error"))} 条返回其他错误，${num(total("turn limit"))} 条因达到轮次上限而停止。仅列出至少出现过上述一种情况的运行渠道。`,
  );

  // Methods: worked examples come from the released prompts.
  const exampleTopic = topicIds.find((t) => t === "berlin") ?? topicIds[0];
  for (const l of langIds) {
    const li = add($("language-examples"), "li");
    add(li, "span", langName[l]);
    const example = add(li, "span", prompts[exampleTopic].recall[l]);
    example.lang = languages[l].tag;
    example.dataset.content = "prompt";
  }
  for (const t of typeIds) {
    const li = add($("type-examples"), "li");
    add(li, "span", typeName[t]);
    const example = add(li, "span", prompts[exampleTopic][t].en);
    example.lang = languages.en.tag;
    example.dataset.content = "prompt";
  }
  $("route-count").textContent = tr(`${num(routes.length)} model and route combinations.`, `共 ${num(routes.length)} 个模型与运行渠道组合。`);
  $("route-list").innerHTML =
    unique(routes.map((r) => r.route))
      .map((product) => {
        const rs = routes.filter((r) => r.route === product);
        return tr(`${esc(product)} (${num(rs.length)}): `, `${esc(product)}（${num(rs.length)}）：`) + comma(rs.map((r) => window.modelLabel.plain(r.model)));
      })
      .join(tr("; ", "；")) + tr(".", "。");
  $("group-list").textContent =
    Object.keys(groups)
      .map((g) => tr(`${groupName(g)}: ${inGroups([g]).length} topics`, `${groupName(g)}：${inGroups([g]).length} 个主题`) + onlyOn([g]))
      .join(tr("; ", "；")) +
    tr(`. World history covers ${comma(Object.keys(regions).map(regionName))}.`, `。世界历史涵盖${comma(Object.keys(regions).map(regionName))}。`);
  const cov = $("coverage").tBodies[0];
  for (const r of routes) {
    const tr = add(cov, "tr");
    const td = add(tr, "td");
    td.append(nameLabel(r.id, r.model));
    add(td, "small", r.route);
    add(tr, "td", num(r.recorded));
    add(tr, "td", num(r.planned));
    add(tr, "td", comma(r.groups.map(groupName)));
  }

  drawResults();
  drawAnswer();
  ready = true;
  function navigate() {
    const target = location.hash && $(location.hash.slice(1));
    if (target instanceof HTMLDetailsElement) target.open = true;
    target?.scrollIntoView();
  }
  $("section-picker").onchange = () => {
    const id = $("section-picker").value;
    $("section-picker").selectedIndex = 0;
    if (!id) return;
    if (location.hash === "#" + id) navigate();
    else location.hash = id;
  };
  window.addEventListener("hashchange", navigate);
  if (location.hash) requestAnimationFrame(navigate);
})();
