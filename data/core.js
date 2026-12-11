/* 核心含义原型。一词一个画面，义项都回到这个画面。
 * 释义取自雅思专项词书里的真实义项。没有条目的词不显示这块。
 */
(function (root) {
  root.DOGVERB_CORE = {
    credit: {
      emoji: '🎫',
      scene: '你手里攥着一张写着“靠谱”的小票，拿着它就能换东西',
      senses: [
        { pos: 'n.', gloss: '信用；赊账', line: '亮出小票，先把货拿走', key: true },
        { pos: 'n.', gloss: '学分', line: '期末老师在你的小票上盖一个章' },
        { pos: 'n.', gloss: '功劳；赞扬', line: '大家在你的小票上添一笔“是他干的”' },
        { pos: 'v.', gloss: '相信；归功于', line: '你把小票递给某人' }
      ],
      root: { text: 'cred-（拉丁 credere，相信）+ -it', cognates: ['believe', 'credible', 'incredible'] },
      confusables: [
        { word: 'trust', note: '是对人的信任本身，credit 是信任换来的可用资源' }
      ]
    },
    encounter: {
      emoji: '💥',
      scene: '窄巷里两个人迎面“砰”地撞上，谁也躲不开',
      senses: [
        { pos: 'v.', gloss: '遇到；碰到', line: '撞上的是熟人', key: true },
        { pos: 'v.', gloss: '遭遇', line: '撞上的是麻烦' },
        { pos: 'n.', gloss: '偶遇；邂逅', line: '撞上的是心动的人' },
        { pos: 'n.', gloss: '交锋；冲突', line: '撞上的是对手，当场就开打' }
      ],
      root: { text: 'en-（进入）+ counter（相对，对着）', cognates: ['counter', 'counterpart'] },
      confusables: [
        { word: 'meet', note: '多指约好见面' },
        { word: 'confront', note: '是主动去面对' }
      ]
    },
    issue: {
      emoji: '🚪',
      scene: '一个出口，东西“嗖”地从里面冲出来',
      senses: [
        { pos: 'n.', gloss: '问题；议题', line: '一件事冲出来，摆在大家面前' },
        { pos: 'v.', gloss: '发布；发行', line: '声明从出口发出去' },
        { pos: 'n.', gloss: '（报刊）期；号', line: '杂志一期一期从出口吐出来' },
        { pos: 'v.', gloss: '发给；分发', line: '物资从出口递到每个人手里' }
      ],
      root: { text: '拉丁 exire，ex-（出）+ ire（走）', cognates: ['exit'] },
      confusables: [
        { word: 'problem', note: '强调麻烦本身，issue 更中性，常指要讨论的议题' }
      ]
    },
    address: {
      emoji: '✉️',
      scene: '你把一封信举到对方面前，封面上写着门牌，嘴也对着他把话说出来',
      senses: [
        { pos: 'n.', gloss: '住址', line: '封面上那行门牌，就是住址' },
        { pos: 'n.', gloss: '演说', line: '你举着信，把要说的话当众讲出来' },
        { pos: 'v.', gloss: '写地址', line: '你在信封上把那行门牌写上去' },
        { pos: 'v.', gloss: '发表演说；对付', line: '你对着这封信开口，把事情说清楚、处理掉' }
      ],
      root: { text: 'ad-（朝向）+ direct（拉丁 dirigere，对准）', cognates: ['direct', 'direction'] },
      confusables: [
        { word: 'speech', note: '是演说稿本身，address 是对着谁把话说出去' },
        { word: 'location', note: '是地点，address 是写在信上的那一行' }
      ]
    },
    figure: {
      emoji: '🔢',
      scene: '黑板上用粉笔写成一个数字，笔画一弯，也成了人的轮廓',
      senses: [
        { pos: 'n.', gloss: '数字', line: '黑板上先写下的是这个数字' },
        { pos: 'n.', gloss: '价格', line: '同一个数字写到价签上，就是价格' },
        { pos: 'n.', gloss: '图形', line: '笔画弯起来，成了图形' },
        { pos: 'v.', gloss: '演算；描绘', line: '你用粉笔把这个数字算出来，也把它画出来' }
      ],
      root: { text: '拉丁 figura（形状），来自 fingere（塑造）', cognates: ['fiction', 'figurative'] },
      confusables: [
        { word: 'number', note: '就是那个数，figure 还可以是图形和身形' },
        { word: 'calculate', note: '只是演算，figure 还能把结果画出来' }
      ]
    },
    deliver: {
      emoji: '📦',
      scene: '你双手把一个包裹递出去，东西离开你的手，到了对方那边',
      senses: [
        { pos: 'v.', gloss: '递送', line: '包裹从你手里交到对方手里' },
        { pos: 'v.', gloss: '陈述', line: '要说的话也像这个包裹，交了出去' },
        { pos: 'v.', gloss: '释放', line: '绳子一松，包里的东西被放出来' }
      ],
      root: { text: 'de-（离开）+ liber（拉丁 liber，自由）', cognates: ['liberate', 'liberty'] },
      confusables: [
        { word: 'send', note: '是寄出去，人不用当面交；deliver 是交到对方手里' },
        { word: 'release', note: '偏放开束缚，deliver 还带着交到对方的方向' }
      ]
    },
    charge: {
      emoji: '🧾',
      scene: '你把一袋重物压到对方肩上，人被压得往前一冲',
      senses: [
        { pos: 'n.', gloss: '费用', line: '肩上这袋东西，要付钱才卸得下' },
        { pos: 'n.', gloss: '指控', line: '袋子上写着一条罪名' },
        { pos: 'n.', gloss: '冲锋', line: '被压着的人只好往前冲' },
        { pos: 'v.', gloss: '控诉；使充满', line: '你把罪名压上去，也把这袋东西灌满' }
      ],
      root: { text: '拉丁 carrus（车）→ carricare（装上车）', cognates: ['cargo', 'carry', 'car'] },
      confusables: [
        { word: 'accuse', note: '是口头指责，charge 是把罪名正式安上去' },
        { word: 'fee', note: '是费用本身，charge 是把这笔账算到人头上' }
      ]
    },
    feature: {
      emoji: '👁️',
      scene: '一张脸上，一只眼睛特别醒目，别人先看见它',
      senses: [
        { pos: 'n.', gloss: '面孔的一部分', line: '这只眼睛是脸上的一块' },
        { pos: 'n.', gloss: '特征；容貌', line: '别人记住你，靠的就是这只醒目的眼睛' },
        { pos: 'v.', gloss: '是特色；特写', line: '海报把这只眼睛画得最大' }
      ],
      root: { text: '拉丁 factura（做成的样子），来自 facere（做）', cognates: ['fact', 'factory', 'feat'] },
      confusables: [
        { word: 'characteristic', note: '是抽象特点，feature 先是脸上看得见的那一块' }
      ]
    },
    present: {
      emoji: '🎁',
      scene: '你把一个礼盒举到对方面前，人就站在眼前',
      senses: [
        { pos: 'n.', gloss: '礼品', line: '手里这个盒子就是礼物' },
        { pos: 'n.', gloss: '现在', line: '人站在眼前的这一刻' },
        { pos: 'adj.', gloss: '现在的；出席的', line: '对方就在面前，没有缺席' },
        { pos: 'v.', gloss: '赠送；介绍', line: '你把盒子递出去，也把人引到面前' }
      ],
      root: { text: '拉丁 prae-（在前）+ esse（存在）', cognates: ['presence', 'represent', 'absent'] },
      confusables: [
        { word: 'gift', note: '就是礼物，present 还指人就在眼前' },
        { word: 'now', note: '是时间点，present 是这一刻人在场' }
      ]
    },
    sound: {
      emoji: '🔔',
      scene: '你敲一下一口没有裂的钟，声音荡出去',
      senses: [
        { pos: 'n.', gloss: '声音；语音', line: '敲下去荡开的就是声音' },
        { pos: 'n.', gloss: '吵闹', line: '连着敲，就成了吵闹' },
        { pos: 'adj.', gloss: '健全的；可靠的；合理的', line: '钟身没有裂，这个判断也站得住' },
        { pos: 'adv.', gloss: '彻底地；充分地', line: '这一下敲得又满又透' }
      ],
      root: { text: '声音义拉丁 sonus；健全义古英语 gesund，两义不同源', cognates: ['sonic', 'consonant'] },
      confusables: [
        { word: 'noise', note: '是吵闹本身，sound 是听得见的声音' },
        { word: 'healthy', note: '多说身体，sound 说东西牢靠或判断站得住' }
      ]
    },
    account: {
      emoji: '📒',
      scene: '你翻开一本账本，左边写经过，右边写数字',
      senses: [
        { pos: 'n.', gloss: '报告；解释', line: '左边那一页把事情讲清楚' },
        { pos: 'n.', gloss: '估价', line: '右边的数字给这件事标上价' },
        { pos: 'v.', gloss: '报帐；解释', line: '你把这一页写完，交给对方看' },
        { pos: 'v.', gloss: '导致', line: '账上这一笔，说明结果是从这里来的' }
      ],
      root: { text: 'ad-（向）+ count（拉丁 computare，计算）', cognates: ['count', 'compute'] },
      confusables: [
        { word: 'report', note: '是报告出去，account 要把经过和数字记在同一本账上' },
        { word: 'explain', note: '只解释，account 还要能对上数' }
      ]
    },
    bear: {
      emoji: '🐻',
      scene: '一头母熊背上驮着小熊，肚子里还怀着一只',
      senses: [
        { pos: 'n.', gloss: '熊', line: '背上驮小熊的就是母熊' },
        { pos: 'v.', gloss: '支承', line: '背上驮着小熊，重量全压在她身上', key: true },
        { pos: 'v.', gloss: '忍受', line: '驮着小熊还走得稳' },
        { pos: 'v.', gloss: '产生', line: '肚子里怀着一只，快生了' }
      ],
      root: { text: '动词古英语 beran（携带）；名词“熊”古英语 bera，两词不同源', cognates: ['birth', 'burden'] },
      confusables: [
        { word: 'endure', note: '只强调忍，bear 还要把重量扛住' }
      ]
    },
    spring: {
      emoji: '🌱',
      scene: '一根弹簧从土里“嘣”地弹起来，缝里冒出新芽',
      senses: [
        { pos: 'n.', gloss: '弹簧', line: '弹起来的就是这根弹簧' },
        { pos: 'v.', gloss: '跳；弹跳；涌出', line: '它从土里跳出来，水也跟着涌出' },
        { pos: 'n.', gloss: '春天；跳跃', line: '新芽冒出来的这一跳，就是春天' },
        { pos: 'adj.', gloss: '春天的', line: '这一跳带出来的，是春天的颜色' }
      ],
      root: { text: '古英语 springan（跳起、迸出）', cognates: ['offspring'] },
      confusables: [
        { word: 'jump', note: '就是跳一下，spring 是从里面迸出来' }
      ]
    },
    settle: {
      emoji: '🪑',
      scene: '你把人按进一张高背长椅，坐定了，事情也定了',
      senses: [
        { pos: 'n.', gloss: '有背长椅', line: '你按他坐下的就是这张高背椅' },
        { pos: 'v.', gloss: '安放；整理', line: '人在椅子上坐正，东西也归好位' },
        { pos: 'v.', gloss: '决定', line: '坐定之后，这件事就算定了' }
      ],
      root: { text: '古英语 setl（座位），同源拉丁 sedere（坐）', cognates: ['sit', 'seat', 'sediment'] },
      confusables: [
        { word: 'decide', note: '是做出选择，settle 是让人和事都坐定、不再动' },
        { word: 'solve', note: '是把问题解开，settle 是把它放到一个位子上' }
      ]
    },
    draft: {
      emoji: '💨',
      scene: '你拉开窗，风被抽进来，你顺着风在纸上拉出几笔',
      senses: [
        { pos: 'n.', gloss: '气流', line: '窗缝里抽进来的那股风' },
        { pos: 'n.', gloss: '草稿', line: '顺着风在纸上拉出的这几笔' },
        { pos: 'n.', gloss: '汇票', line: '纸上这一笔，是让银行把钱抽过来' },
        { pos: 'v.', gloss: '起草；征兵', line: '你把这几笔写成稿，也把人的名字抽进名单' }
      ],
      root: { text: 'draw 的名词形，古英语 dragan（拉、抽）', cognates: ['draw', 'drag'] },
      confusables: [
        { word: 'sketch', note: '只是草图，draft 是抽出来的第一稿，还可以是风和汇票' }
      ]
    },
    novel: {
      emoji: '📖',
      scene: '你翻开一本刚印好的故事书，纸是新的，故事也新',
      senses: [
        { pos: 'n.', gloss: '小说；长篇故事', line: '手里这本新书就是小说' },
        { pos: 'adj.', gloss: '新奇的；异常的', line: '纸是新的，里面的想法也新鲜得少见' }
      ],
      root: { text: '拉丁 novus（新的）的小称 novellus', cognates: ['novice', 'innovate', 'renovate'] },
      confusables: [
        { word: 'story', note: '是故事，novel 是一本新的长篇' },
        { word: 'new', note: '只说新，novel 还带着少见、新奇' }
      ]
    },
    cast: {
      emoji: '🎭',
      scene: '你扬手一抛，人被抛上舞台，金属被抛进模子',
      senses: [
        { pos: 'v.', gloss: '投；掷；抛', line: '你扬手，东西飞出去' },
        { pos: 'n.', gloss: '演员阵容', line: '被抛上舞台的这一拨人' },
        { pos: 'n.', gloss: '投掷；铸件', line: '飞出去的那一下，冷却后留在模子里' }
      ],
      root: { text: '古诺尔斯语 kasta（扔、抛）', cognates: ['broadcast', 'forecast'] },
      confusables: [
        { word: 'throw', note: '就是扔出去，cast 还把人留在角色里、把金属留在模子里' }
      ]
    },
    subject: {
      emoji: '📌',
      scene: '你把一张纸条按在桌面下，人也被按在这张纸条下面',
      senses: [
        { pos: 'n.', gloss: '科目；主题', line: '压在下面的纸条，就是要谈的题目' },
        { pos: 'n.', gloss: '臣民', line: '被按在下面的那个人' },
        { pos: 'adj.', gloss: '服从的；隶属的；易患的', line: '人在题目下面，只好听上面的，病也压到身上' },
        { pos: 'adv.', gloss: '在条件下', line: '能不能起来，要看纸条上怎么写' }
      ],
      root: { text: 'sub-（在下）+ ject（拉丁 jacere，扔）', cognates: ['object', 'inject', 'project'] },
      confusables: [
        { word: 'topic', note: '只是题目，subject 是被放在它下面的学科和人' },
        { word: 'citizen', note: '是公民，subject 是被治于人下的臣民' }
      ]
    },
    contract: {
      emoji: '📜',
      scene: '两个人把一张纸从两头往中间一拉，纸缩短，约定也收紧',
      senses: [
        { pos: 'n.', gloss: '合约；婚约；契约', line: '拉到中间的这张纸就是合约' },
        { pos: 'v.', gloss: '使缩短；使皱缩', line: '纸被拉得皱起来、变短' },
        { pos: 'v.', gloss: '感染', line: '病也像被拉到身上，贴住了' }
      ],
      root: { text: 'con-（一起）+ tract（拉丁 trahere，拉）', cognates: ['attract', 'extract', 'tractor'] },
      confusables: [
        { word: 'agreement', note: '是说定了，contract 是把双方拉到同一张纸上' },
        { word: 'shrink', note: '只说变小，contract 还带着往一起拉' }
      ]
    },
    object: {
      emoji: '🧱',
      scene: '你把一块砖扔到路中间，砖挡在面前',
      senses: [
        { pos: 'n.', gloss: '物体', line: '路中间这块砖就是一个物体' },
        { pos: 'n.', gloss: '目标；目的', line: '砖扔向的那个点' },
        { pos: 'v.', gloss: '反对', line: '你对着这块砖开口，把话扔回去' }
      ],
      root: { text: 'ob-（对着）+ ject（拉丁 jacere，扔）', cognates: ['subject', 'reject', 'project'] },
      confusables: [
        { word: 'thing', note: '是东西，object 是被扔到眼前、挡着路的那个' },
        { word: 'oppose', note: '是站到对面，object 是把反对的话扔出去' }
      ]
    },
    remind: {
      emoji: '🔔',
      scene: '闹钟响了，把忘掉的事拉回脑子里',
      senses: [
        { pos: 'v.', gloss: '提醒', line: '闹钟响给你听', key: true },
        { pos: 'v.', gloss: '使想起', line: '忘掉的事又回到脑子里' }
      ],
      root: { text: 're-（再）+ mind（记在心里）' }
    },
    famous: {
      emoji: '🌟',
      scene: '名字传遍大街小巷，人人都知道',
      senses: [
        { pos: 'adj.', gloss: '出名的', line: '名字传遍大街小巷', key: true },
        { pos: 'adj.', gloss: '极好的', line: '出名到人人称赞' }
      ],
      root: { text: 'fame（名声）+ -ous' }
    },
    theatre: {
      emoji: '🎭',
      scene: '幕布拉开，台上演，台下看',
      senses: [
        { pos: 'n.', gloss: '剧场', line: '幕布拉开的地方', key: true },
        { pos: 'n.', gloss: '戏院', line: '台上演戏，台下看戏' },
        { pos: 'n.', gloss: '电影院', line: '银幕上放电影' }
      ]
    },
    academic: {
      emoji: '🎓',
      scene: '教授在大学里做学问，讲的都是书本上的道理',
      senses: [
        { pos: 'adj.', gloss: '学术的', line: '教授埋头做的学问', key: true },
        { pos: 'adj.', gloss: '学院的', line: '发生在大学校园里' },
        { pos: 'adj.', gloss: '不切实际的', line: '离了书本就用不上' },
        { pos: 'n.', gloss: '学者', line: '那个教授' },
        { pos: 'n.', gloss: '大学教师', line: '在大学里教书的人' },
        { pos: 'n.', gloss: '大学生', line: '在大学里读书的人' }
      ]
    },
    loan: {
      emoji: '🏦',
      scene: '银行把钱借给你，你按月还',
      senses: [
        { pos: 'n.', gloss: '贷款', line: '银行借给你的那笔钱', key: true },
        { pos: 'n.', gloss: '借出', line: '钱从银行借出来' },
        { pos: 'v.', gloss: '借', line: '你从银行借钱' },
        { pos: 'v.', gloss: '借给', line: '银行把钱借给你' },
        { pos: 'v.', gloss: '供应货款', line: '银行把款供出来' }
      ]
    },
    negative: {
      emoji: '➖',
      scene: '温度计掉到零下，他摇头说今天去不了了',
      senses: [
        { pos: 'adj.', gloss: '消极的', line: '还没试先说去不了', key: true },
        { pos: 'adj.', gloss: '否定的', line: '摇头说不' },
        { pos: 'adj.', gloss: '负的', line: '零下的那个负号' },
        { pos: 'n.', gloss: '负数', line: '零以下的数' },
        { pos: 'n.', gloss: '否定', line: '那个摇头' },
        { pos: 'n.', gloss: '否定语', line: '说出口的“不”' }
      ],
      root: { text: 'neg-（否认）+ -ative' }
    },
    representative: {
      emoji: '🧑‍💼',
      scene: '他站在众人前面，替大家说话',
      senses: [
        { pos: 'n.', gloss: '代表', line: '替大家说话的那个人', key: true },
        { pos: 'n.', gloss: '众议员', line: '在议会里替选民说话的人' },
        { pos: 'n.', gloss: '典型', line: '站出来就能代表一类人' },
        { pos: 'adj.', gloss: '代理的', line: '替别人出面' },
        { pos: 'adj.', gloss: '表现的', line: '把大家的意思表现出来' },
        { pos: 'adj.', gloss: '描写的', line: '描写的正是这一类人' }
      ],
      root: { text: 're-（再）+ present（呈现）——把大家的意思再呈现出来' }
    },
    historical: {
      emoji: '🏛️',
      scene: '老城墙还在，几百年前的事都刻在上面',
      senses: [
        { pos: 'adj.', gloss: '历史的', line: '几百年前的事', key: true },
        { pos: 'adj.', gloss: '历史上的', line: '发生在过去的岁月里' },
        { pos: 'adj.', gloss: '史实的', line: '刻在城墙上的真事' }
      ]
    },
    medicine: {
      emoji: '💊',
      scene: '医生开了药，病人按时吃',
      senses: [
        { pos: 'n.', gloss: '药', line: '医生开的那几片', key: true },
        { pos: 'n.', gloss: '医学', line: '医生学的这门学问' },
        { pos: 'n.', gloss: '内科', line: '不动刀、靠吃药治的那一科' },
        { pos: 'v.', gloss: '给...用药', line: '把药给病人吃' }
      ]
    },
    usual: {
      emoji: '🌅',
      scene: '每天早上，他照旧喝一杯咖啡',
      senses: [
        { pos: 'adj.', gloss: '通常的', line: '照旧的那杯咖啡', key: true },
        { pos: 'adj.', gloss: '平常的', line: '和平常一样，没什么特别' }
      ]
    },
    finding: {
      emoji: '🔍',
      scene: '科学家挖了三年，终于挖到了那块化石',
      senses: [
        { pos: 'n.', gloss: '发现', line: '挖到的那一刻', key: true },
        { pos: 'n.', gloss: '发现物', line: '挖出来的那块化石' },
        { pos: 'n.', gloss: '决定', line: '查清之后下的结论' }
      ]
    },
    grab: {
      emoji: '✊',
      scene: '他一把抓住掉下来的杯子',
      senses: [
        { pos: 'v.', gloss: '抓取', line: '一把抓住', key: true },
        { pos: 'v.', gloss: '抢去', line: '从别人手里抢走' },
        { pos: 'v.', gloss: '攫取', line: '猛地夺过来' },
        { pos: 'n.', gloss: '抓握', line: '那一把的动作' },
        { pos: 'n.', gloss: '掠夺', line: '抢东西的行径' },
        { pos: 'n.', gloss: '强占', line: '硬抢过来占为己有' }
      ]
    },
    classroom: {
      emoji: '🏫',
      scene: '老师站在讲台上，学生坐在下面听课',
      senses: [
        { pos: 'n.', gloss: '教室', line: '上课的那个房间', key: true }
      ]
    },
    photograph: {
      emoji: '📷',
      scene: '咔嚓一声，人像留在了相纸上',
      senses: [
        { pos: 'n.', gloss: '照片', line: '留在相纸上的人像', key: true },
        { pos: 'n.', gloss: '相片', line: '同一张照片' },
        { pos: 'n.', gloss: '逼真的描绘', line: '写得像照片一样真' },
        { pos: 'v.', gloss: '照相', line: '按下快门那一下' },
        { pos: 'v.', gloss: '摄影', line: '拿着相机拍' }
      ],
      root: { text: 'photo-（光）+ graph（写）——用光写下来' }
    },
    formal: {
      emoji: '👔',
      scene: '他穿西装打领带，按规矩行礼',
      senses: [
        { pos: 'adj.', gloss: '正式的', line: '穿西装打领带的场合', key: true },
        { pos: 'adj.', gloss: '礼仪的', line: '按规矩行礼' },
        { pos: 'adj.', gloss: '形式的', line: '只走个形式' },
        { pos: 'n.', gloss: '正式的社交活动', line: '要穿礼服去的晚会' }
      ]
    },
    daily: {
      emoji: '🗓️',
      scene: '太阳每天升起，报纸每天送到',
      senses: [
        { pos: 'adj.', gloss: '每日的', line: '每天都来的', key: true },
        { pos: 'adj.', gloss: '日常的', line: '日常生活里的' },
        { pos: 'adv.', gloss: '每日地', line: '一天一天地' },
        { pos: 'adv.', gloss: '日常地', line: '天天如此' },
        { pos: 'n.', gloss: '日报', line: '每天送到的那份报纸' }
      ]
    },
    writing: {
      emoji: '✍️',
      scene: '他伏案写了一夜，稿纸堆成了山',
      senses: [
        { pos: 'n.', gloss: '著作', line: '写成的那部作品', key: true },
        { pos: 'n.', gloss: '书写', line: '伏案写的动作' },
        { pos: 'n.', gloss: '笔迹', line: '纸上留下的字迹' }
      ]
    },
    pension: {
      emoji: '👴',
      scene: '退休以后，国家每月发钱养老',
      senses: [
        { pos: 'n.', gloss: '养老金', line: '每月发来养老的钱', key: true },
        { pos: 'n.', gloss: '退休金', line: '退休后领的钱' },
        { pos: 'n.', gloss: '津贴', line: '额外补的那一份' },
        { pos: 'v.', gloss: '发给退休金', line: '国家把钱发下来' },
        { pos: 'v.', gloss: '用津贴拉拢', line: '拿钱把人拉过来' }
      ]
    },
    familiar: {
      emoji: '🏠',
      scene: '老朋友推门进来，一点不生分',
      senses: [
        { pos: 'adj.', gloss: '熟悉的', line: '一点不生分', key: true },
        { pos: 'adj.', gloss: '常见的', line: '天天见，不稀奇' },
        { pos: 'adj.', gloss: '亲密的', line: '像家人一样近' },
        { pos: 'n.', gloss: '熟友', line: '那个老朋友' },
        { pos: 'n.', gloss: '常客', line: '天天来的客人' }
      ],
      root: { text: 'family（家人）——像家人一样熟' }
    },
    unemployment: {
      emoji: '📉',
      scene: '工厂关了门，工人没了活干',
      senses: [
        { pos: 'n.', gloss: '失业', line: '没了活干', key: true },
        { pos: 'n.', gloss: '失业人数', line: '没活干的人有多少' }
      ],
      root: { text: 'un-（不）+ employ（雇用）——没人雇用' }
    },
    actor: {
      emoji: '🎬',
      scene: '他站在镜头前，演谁像谁',
      senses: [
        { pos: 'n.', gloss: '男演员', line: '镜头前演戏的人', key: true },
        { pos: 'n.', gloss: '行动者', line: '真正动手做事的人' }
      ],
      root: { text: 'act（演；做）+ -or（人）' }
    },
    asset: {
      emoji: '💎',
      scene: '他手里有房有存款，还有一身本事',
      senses: [
        { pos: 'n.', gloss: '资产', line: '房和存款', key: true },
        { pos: 'n.', gloss: '有益的东西', line: '一身本事也是宝' }
      ]
    },
    birth: {
      emoji: '👶',
      scene: '婴儿哭着来到这个世界',
      senses: [
        { pos: 'n.', gloss: '出生', line: '来到世界的那一刻', key: true },
        { pos: 'n.', gloss: '起源', line: '一件事的开头' }
      ]
    },
    democracy: {
      emoji: '🗳️',
      scene: '大家投票，票多的人说了算',
      senses: [
        { pos: 'n.', gloss: '民主政治', line: '投票决定大事', key: true },
        { pos: 'n.', gloss: '民主主义', line: '人人有份做主' }
      ],
      root: { text: 'demo-（人民）+ -cracy（统治）——人民做主' }
    },
    eastern: {
      emoji: '🌄',
      scene: '太阳从东方升起，那边的人先看到天亮',
      senses: [
        { pos: 'adj.', gloss: '东方的', line: '太阳升起的那边', key: true },
        { pos: 'adj.', gloss: '向东的', line: '朝着太阳升起的方向' },
        { pos: 'adj.', gloss: '自东的', line: '从东方来的' },
        { pos: 'n.', gloss: '东方人', line: '住在东方的人' },
        { pos: 'n.', gloss: '东正教徒', line: '信东正教的人' }
      ]
    },
    factory: {
      emoji: '🏭',
      scene: '流水线转个不停，产品一件件出来',
      senses: [
        { pos: 'n.', gloss: '工厂', line: '流水线在的地方', key: true },
        { pos: 'n.', gloss: '产生地', line: '产品产生的地方' },
        { pos: 'n.', gloss: '代理店', line: '厂家设的代办点' }
      ],
      root: { text: 'fact-（做）+ -ory（场所）——做东西的地方' }
    },
    circle: {
      emoji: '⭕',
      scene: '他绕着操场跑了一圈，又回到起点',
      senses: [
        { pos: 'n.', gloss: '循环', line: '跑一圈又回到起点', key: true },
        { pos: 'n.', gloss: '圆周', line: '操场那一圈的边' },
        { pos: 'n.', gloss: '社交圈', line: '围在一起的那群人' },
        { pos: 'v.', gloss: '围着', line: '人围成一圈' },
        { pos: 'v.', gloss: '环绕', line: '绕着操场跑' },
        { pos: 'v.', gloss: '盘旋', line: '鸟在天上绕圈飞' }
      ]
    },
    selection: {
      emoji: '🛒',
      scene: '他在货架前挑来挑去，最后选了一件',
      senses: [
        { pos: 'n.', gloss: '选择', line: '挑来挑去的动作', key: true },
        { pos: 'n.', gloss: '精选品', line: '选出来的那件好东西' },
        { pos: 'n.', gloss: '选文', line: '选进书里的文章' }
      ]
    },
    clean: {
      emoji: '🧼',
      scene: '他把屋子擦得一尘不染',
      senses: [
        { pos: 'adj.', gloss: '干净的', line: '一尘不染', key: true },
        { pos: 'adj.', gloss: '清白的', line: '没做过亏心事' },
        { pos: 'adj.', gloss: '简洁的', line: '不拖泥带水' },
        { pos: 'v.', gloss: '清理', line: '动手擦' },
        { pos: 'v.', gloss: '使干净', line: '擦到干净为止' },
        { pos: 'v.', gloss: '出空', line: '把里面的东西全清出去' },
        { pos: 'adv.', gloss: '清洁地', line: '干干净净地' },
        { pos: 'adv.', gloss: '完全地', line: '一点不剩地' }
      ]
    },
    rural: {
      emoji: '🌾',
      scene: '田野一望无际，村子里炊烟袅袅',
      senses: [
        { pos: 'adj.', gloss: '乡下的', line: '村子里的生活', key: true },
        { pos: 'adj.', gloss: '田园的', line: '田野风光' },
        { pos: 'adj.', gloss: '乡村风味的', line: '带着乡土气' }
      ],
      confusables: [
        { word: 'urban', note: '城市的，与 rural 相对' }
      ]
    },
    neck: {
      emoji: '🦒',
      scene: '长颈鹿伸长脖子，够树顶的叶子',
      senses: [
        { pos: 'n.', gloss: '脖子', line: '伸长的那一段', key: true },
        { pos: 'n.', gloss: '衣领', line: '衣服围着脖子的那一圈' },
        { pos: 'n.', gloss: '颈', line: '瓶子细细的那一段' },
        { pos: 'v.', gloss: '拥抱', line: '搂着脖子抱' },
        { pos: 'v.', gloss: '拥吻', line: '搂着脖子亲' },
        { pos: 'v.', gloss: '收缩', line: '细下去的那一段' }
      ]
    },
    plastic: {
      emoji: '🧴',
      scene: '这瓶子捏得扁，又能弹回来',
      senses: [
        { pos: 'n.', gloss: '塑料', line: '做瓶子的材料', key: true },
        { pos: 'adj.', gloss: '塑料的', line: '塑料做的' },
        { pos: 'adj.', gloss: '可塑的', line: '捏得扁又弹回来' },
        { pos: 'adj.', gloss: '塑造的', line: '能塑成各种形状' },
        { pos: 'n.', gloss: '可塑体', line: '能捏成形的东西' },
        { pos: 'n.', gloss: '可塑性物质', line: '有可塑性的材料' }
      ]
    },
    examination: {
      emoji: '📝',
      scene: '考场里静悄悄，学生埋头答题，老师来回巡视',
      senses: [
        { pos: 'n.', gloss: '考试', line: '埋头答题那一场', key: true },
        { pos: 'n.', gloss: '测验', line: '小考一场' },
        { pos: 'n.', gloss: '审查', line: '老师仔细检查' }
      ]
    },
    declare: {
      emoji: '📢',
      scene: '他站上台，当众宣布结果',
      senses: [
        { pos: 'v.', gloss: '宣布', line: '当众说出来', key: true },
        { pos: 'v.', gloss: '声明', line: '正式表明立场' },
        { pos: 'v.', gloss: '申报', line: '向海关如实报上' }
      ],
      root: { text: 'de-（加强）+ clar-（清楚）——说得清清楚楚' }
    },
    substantial: {
      emoji: '🧱',
      scene: '这堵墙厚实得很，推都推不动',
      senses: [
        { pos: 'adj.', gloss: '实质上的', line: '真有分量，不是空架子', key: true },
        { pos: 'adj.', gloss: '物质的', line: '实实在在摸得着' },
        { pos: 'adj.', gloss: '有内容的', line: '里面有真东西' },
        { pos: 'n.', gloss: '重要材料', line: '构成墙体的砖石' },
        { pos: 'n.', gloss: '有实际价值的东西', line: '推不动的厚实' }
      ]
    },
    abuse: {
      emoji: '🚫',
      scene: '他把药当饭吃，还动手打人',
      senses: [
        { pos: 'n.', gloss: '滥用', line: '把药当饭吃', key: true },
        { pos: 'v.', gloss: '滥用', line: '药吃过量' },
        { pos: 'n.', gloss: '虐待', line: '动手打人' },
        { pos: 'v.', gloss: '虐待', line: '对人下狠手' },
        { pos: 'v.', gloss: '辱骂', line: '开口骂人' },
        { pos: 'n.', gloss: '恶习', line: '改不掉的坏习惯' }
      ]
    },
    suitable: {
      emoji: '👟',
      scene: '这双鞋不大不小，正好合脚',
      senses: [
        { pos: 'adj.', gloss: '适当的', line: '正好合脚', key: true },
        { pos: 'adj.', gloss: '相配的', line: '和脚正相配' }
      ]
    },
    map: {
      emoji: '🗺️',
      scene: '他摊开地图，手指点着要去的地方',
      senses: [
        { pos: 'n.', gloss: '地图', line: '摊开的那张纸', key: true },
        { pos: 'n.', gloss: '天体图', line: '画着星星的图' },
        { pos: 'n.', gloss: '映像', line: '把地形映在纸上' },
        { pos: 'v.', gloss: '绘制地图', line: '一笔一笔把地形画下来' },
        { pos: 'v.', gloss: '映射', line: '一一对应过去' },
        { pos: 'v.', gloss: '计划', line: '先在图上定好路线' }
      ]
    },
    equal: {
      emoji: '⚖️',
      scene: '天平两边一样重，谁也不低谁一头',
      senses: [
        { pos: 'adj.', gloss: '平等的', line: '谁也不低谁一头', key: true },
        { pos: 'adj.', gloss: '相等的', line: '两边一样重' },
        { pos: 'adj.', gloss: '胜任的', line: '本事够得上这活儿' },
        { pos: 'v.', gloss: '等于', line: '两边划等号' },
        { pos: 'v.', gloss: '比得上', line: '本事不输对方' },
        { pos: 'n.', gloss: '对手', line: '旗鼓相当的人' },
        { pos: 'n.', gloss: '匹敌', line: '能与之匹敌的人' },
        { pos: 'n.', gloss: '同辈', line: '地位相同的人' }
      ],
      root: { text: 'equ-（相等）+ -al' }
    },
    literature: {
      emoji: '📚',
      scene: '书架上摆满了小说和诗集',
      senses: [
        { pos: 'n.', gloss: '文学', line: '小说和诗集', key: true },
        { pos: 'n.', gloss: '文艺', line: '文学艺术' },
        { pos: 'n.', gloss: '著作', line: '写成的书' }
      ]
    },
    reasonable: {
      emoji: '🤝',
      scene: '他开的价不高不低，讲得通',
      senses: [
        { pos: 'adj.', gloss: '合理的', line: '讲得通', key: true },
        { pos: 'adj.', gloss: '明理的', line: '讲道理的人' },
        { pos: 'adj.', gloss: '适当的', line: '不高不低，正合适' }
      ]
    },
    offence: {
      emoji: '🚨',
      scene: '他闯了红灯，还把交警惹火了',
      senses: [
        { pos: 'n.', gloss: '犯罪', line: '闯红灯犯了法', key: true },
        { pos: 'n.', gloss: '违反', line: '违反了交规' },
        { pos: 'n.', gloss: '冒犯', line: '把交警惹火了' }
      ],
      confusables: [
        { word: 'offend', note: '动词，冒犯；offence 是名词' }
      ]
    },
    desire: {
      emoji: '❤️',
      scene: '他眼巴巴望着橱窗里的那块表',
      senses: [
        { pos: 'n.', gloss: '欲望', line: '眼巴巴望着的心', key: true },
        { pos: 'n.', gloss: '要求', line: '心里想要的东西' },
        { pos: 'v.', gloss: '渴望', line: '望眼欲穿' },
        { pos: 'v.', gloss: '想要', line: '心里想要' },
        { pos: 'v.', gloss: '请求', line: '开口求人给' }
      ]
    },
    working: {
      emoji: '🔧',
      scene: '机器转个不停，工人在旁边忙活',
      senses: [
        { pos: 'adj.', gloss: '工作的', line: '工人忙活的样子', key: true },
        { pos: 'adj.', gloss: '劳动的', line: '靠劳动吃饭' },
        { pos: 'adj.', gloss: '经营的', line: '工厂运转经营' },
        { pos: 'n.', gloss: '工作', line: '手上的活儿' },
        { pos: 'n.', gloss: '运转', line: '机器转个不停' },
        { pos: 'n.', gloss: '劳动', line: '出力干活' }
      ]
    },
    detailed: {
      emoji: '🔎',
      scene: '他把每个细节都写得清清楚楚',
      senses: [
        { pos: 'adj.', gloss: '详细的', line: '每个细节都写清', key: true },
        { pos: 'adj.', gloss: '复杂的', line: '细节多到绕' }
      ]
    },
    appointment: {
      emoji: '📅',
      scene: '他和医生约好了周三上午见',
      senses: [
        { pos: 'n.', gloss: '约会', line: '约好的那次见面', key: true },
        { pos: 'n.', gloss: '委任的职位', line: '被任命的那个位子' },
        { pos: 'n.', gloss: '委派', line: '上级派他去' }
      ]
    },
    fuel: {
      emoji: '⛽',
      scene: '油箱加满油，车又能跑了',
      senses: [
        { pos: 'n.', gloss: '燃料', line: '油箱里的油', key: true },
        { pos: 'n.', gloss: '木炭', line: '烧火用的炭' },
        { pos: 'v.', gloss: '加燃料', line: '把油加满' },
        { pos: 'v.', gloss: '供燃料', line: '给车供油' },
        { pos: 'v.', gloss: '得到燃料', line: '车得到了油' }
      ]
    },
    instruction: {
      emoji: '📋',
      scene: '说明书上一步步写着怎么做',
      senses: [
        { pos: 'n.', gloss: '指令', line: '一步步的命令', key: true },
        { pos: 'n.', gloss: '教导', line: '教你怎么做' },
        { pos: 'n.', gloss: '命令', line: '必须照做的吩咐' }
      ],
      root: { text: 'instruct（教；指示）+ -ion' }
    },
    enterprise: {
      emoji: '🏢',
      scene: '他白手起家，把小公司做大了',
      senses: [
        { pos: 'n.', gloss: '企业', line: '他做大的那家公司', key: true },
        { pos: 'n.', gloss: '事业心', line: '想干一番事业的心' },
        { pos: 'n.', gloss: '进取心', line: '一直往前闯的劲儿' }
      ]
    },
    bedroom: {
      emoji: '🛏️',
      scene: '床铺好了，灯一关就能睡',
      senses: [
        { pos: 'n.', gloss: '卧室', line: '睡觉的房间', key: true }
      ]
    },
    metal: {
      emoji: '🔩',
      scene: '铁块沉甸甸的，敲上去当当响',
      senses: [
        { pos: 'n.', gloss: '金属', line: '沉甸甸的铁块', key: true },
        { pos: 'n.', gloss: '金属制品', line: '铁打成的东西' },
        { pos: 'n.', gloss: '合金', line: '几种金属熔在一起' },
        { pos: 'adj.', gloss: '金属制的', line: '金属做的' },
        { pos: 'v.', gloss: '以金属覆盖', line: '表面包一层金属' }
      ]
    }
  };
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
