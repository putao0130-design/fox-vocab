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
      scene: '一头熊用肩膀扛着一根结了果的木头',
      senses: [
        { pos: 'n.', gloss: '熊', line: '扛木头的就是这头熊' },
        { pos: 'v.', gloss: '支承', line: '肩膀把这根木头扛住' },
        { pos: 'v.', gloss: '忍受', line: '木头压着，它没有放下' },
        { pos: 'v.', gloss: '产生', line: '枝上结出了果子' }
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
    }
  };
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
