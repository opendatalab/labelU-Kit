import type { ImageAnnotatorProps } from '@labelu/image-annotator-react';

export interface ImagePreset {
  id: string;
  label: string;
  description: string;
  config: NonNullable<ImageAnnotatorProps['config']>;
  samples: NonNullable<ImageAnnotatorProps['samples']>;
  preAnnotations?: ImageAnnotatorProps['preAnnotations'];
  preAnnotationLabels?: ImageAnnotatorProps['preAnnotationLabels'];
}

const BASE = import.meta.env.BASE_URL;

const balloonPolygons = [
  {
    id: 'b2c7aeff-750c-47aa-ad25-fffefd77bc9f',
    type: 'spline' as const,
    points: [
      { id: '27f04d0c-9d00-4ee0-859f-a5738c4c2483', x: 568.5025472472379, y: 237.5099467962562 },
      { id: 'a83b2c22-0857-4f04-b7a3-c0f2a6c9ac6e', x: 625.8424809655583, y: 279.6572485037396 },
      { id: '7872ce10-633e-4d67-94de-397b9cd5e728', x: 575.3637358972933, y: 363.95185191870627 },
      { id: 'e774af8e-3a2b-4744-ad18-b3450f1cb558', x: 578.3042453187456, y: 383.0651631581465 },
      { id: '391c3d53-d038-4398-a98f-da0d933bf1c5', x: 564.0917831150593, y: 381.5949084474202 },
      { id: 'a044e475-70b3-40fc-849a-771a5be3eadd', x: 565.5620378257856, y: 363.95185191870627 },
      { id: '0e057d7a-df32-436d-b727-a082cd66ca38', x: 558.2107642721547, y: 350.2294746185955 },
      { id: '65d1cc5d-70d1-4456-bc21-6fc880b10040', x: 515.0832927575207, y: 278.67707869658875 },
    ],
    controlPoints: [
      { x: 591.0464528117058, y: 237.5099467962562 },
      { x: 624.3722262548322, y: 256.62325803569644 },
      { x: 625.8424809655583, y: 320.82438040407214 },
      { x: 575.3637358972933, y: 363.95185191870627 },
      { x: 575.3637358972933, y: 363.95185191870627 },
      { x: 578.3042453187456, y: 383.0651631581465 },
      { x: 578.3042453187456, y: 383.0651631581465 },
      { x: 564.0917831150593, y: 381.5949084474202 },
      { x: 564.0917831150593, y: 381.5949084474202 },
      { x: 565.5620378257856, y: 363.95185191870627 },
      { x: 565.5620378257856, y: 363.95185191870627 },
      { x: 562.1314435007578, y: 353.66006894362323 },
      { x: 554.2900850435517, y: 346.79888029356766 },
      { x: 515.0832927575207, y: 311.02268233256433 },
      { x: 513.6130380467944, y: 260.0538523607241 },
      { x: 545.9586416827701, y: 237.5099467962562 },
    ],
    label: 'balloon',
    order: 1,
    visible: true,
    tool: 'polygon' as const,
    attributes: { pattern: ['striped'] },
  },
  {
    id: '3d243337-cd33-4d09-a072-9fbe9d5f3158',
    type: 'spline' as const,
    points: [
      { id: 'edcef7c5-c592-404b-9435-d30df7473dfd', x: 283.92070471593144, y: 237.6935217759191 },
      { id: '67c9996f-cbcf-4302-bc8d-ff5935d46189', x: 292.69642243743016, y: 244.79152875654304 },
      { id: '95de3b5d-6e26-4a0f-b6f4-a5a56d36101f', x: 285.59841545680615, y: 255.63212123604148 },
      { id: '438c37da-9f67-46b0-b61c-4d6fa0075077', x: 285.4693607844312, y: 258.987542717791 },
      { id: '06a3d45d-d571-4001-9219-69d57e02faf2', x: 281.85582995793175, y: 258.987542717791 },
      { id: 'fb43c266-b080-47f6-95a3-9ab0c8fd7056', x: 280.56528323418195, y: 254.47062918466665 },
      { id: 'aeae86d8-0cf7-473d-b9e5-98cc35d56bee', x: 275.2740416668077, y: 245.5658567907929 },
    ],
    controlPoints: [
      { x: 288.3085635766808, y: 237.82257644829403 },
      { x: 292.69642243743016, y: 240.53272456816867 },
      { x: 292.69642243743016, y: 249.05033294491741 },
      { x: 285.72747012918114, y: 253.18008246091688 },
      { x: 285.4693607844312, y: 258.0841600111661 },
      { x: 285.4693607844312, y: 258.987542717791 },
      { x: 285.4693607844312, y: 258.987542717791 },
      { x: 281.85582995793175, y: 258.987542717791 },
      { x: 281.85582995793175, y: 258.987542717791 },
      { x: 280.56528323418195, y: 254.47062918466665 },
      { x: 280.56528323418195, y: 254.47062918466665 },
      { x: 275.14498699443266, y: 250.21182499629217 },
      { x: 275.6612056839327, y: 240.91988858529365 },
      { x: 279.5328458551821, y: 237.56446710354416 },
    ],
    label: 'balloon',
    order: 2,
    visible: true,
    tool: 'polygon' as const,
    attributes: { pattern: ['checkered'] },
  },
  {
    id: 'b0f5a766-1365-4959-af84-0162778e1125',
    type: 'spline' as const,
    points: [
      { id: '2d7486d5-0c78-4d48-b6ce-dc928dad67eb', x: 320.0295011345161, y: 141.45330569548014 },
      { id: '6793b0c2-4867-41d3-9056-d25618dd2277', x: 368.0578216849042, y: 176.73941875290805 },
      { id: 'a8f62edd-9b46-40a5-b09d-ec1ffafb75b7', x: 335.71221804892855, y: 242.90088073558547 },
      { id: '0eaf481e-849a-438f-b662-629af10c81c3', x: 322.9700105559685, y: 256.6232580356964 },
      { id: 'bda51d34-19ab-413a-aa3e-426eda365d08', x: 323.9501803631193, y: 272.30597495010875 },
      { id: '02f802ab-87e8-451b-b547-e0433325de47', x: 314.14848229161146, y: 271.81589004653335 },
      { id: '176d6c1c-8680-4497-ba59-76591b7c57b0', x: 312.18814267730994, y: 254.1728335178194 },
      { id: 'f8817f5c-43a2-478f-94e2-956c7886af52', x: 273.47143529485425, y: 180.6600979815112 },
    ],
    controlPoints: [
      { x: 334.7320482417778, y: 141.45330569548014 },
      { x: 368.0578216849042, y: 151.25500376698787 },
      { x: 368.0578216849042, y: 215.45612613536372 },
      { x: 342.57340669898394, y: 233.58926756765314 },
      { x: 328.85102939887315, y: 252.21249390351784 },
      { x: 322.9700105559685, y: 253.19266371066865 },
      { x: 322.9700105559685, y: 260.0538523607241 },
      { x: 323.9501803631193, y: 271.81589004653335 },
      { x: 323.9501803631193, y: 271.81589004653335 },
      { x: 314.14848229161146, y: 271.81589004653335 },
      { x: 314.14848229161146, y: 271.81589004653335 },
      { x: 313.1683124844607, y: 256.6232580356964 },
      { x: 311.20797287015915, y: 252.7025788070932 },
      { x: 272.98135039127885, y: 206.63459787100666 },
      { x: 271.5110956805527, y: 152.2351735741387 },
      { x: 305.3269540272545, y: 141.45330569548014 },
    ],
    label: 'balloon',
    order: 3,
    visible: true,
    tool: 'polygon' as const,
    attributes: { pattern: ['striped'] },
  },
];

const mixedCyclingRects = [
  {
    id: 'demo-helmet-1',
    x: 1164.5,
    y: 267.0,
    width: 110.1,
    height: 90.2,
    label: 'helmet',
    order: 1,
    tool: 'rect' as const,
    attributes: { color: ['black'], occlusion: ['none'] },
  },
  {
    id: 'demo-rider-1',
    x: 1052,
    y: 262,
    width: 382,
    height: 675,
    label: 'rider',
    order: 2,
    tool: 'rect' as const,
    attributes: { bib_number: '457', posture: ['standing'] },
  },
  {
    id: 'demo-helmet-2',
    x: 928,
    y: 230,
    width: 96,
    height: 84,
    label: 'helmet',
    order: 3,
    tool: 'rect' as const,
    attributes: { color: ['yellow'], occlusion: ['none'] },
  },
  {
    id: 'demo-rider-2',
    x: 838,
    y: 226,
    width: 258,
    height: 598,
    label: 'rider',
    order: 4,
    tool: 'rect' as const,
    attributes: { bib_number: '380', posture: ['seated'] },
  },
  {
    id: 'demo-helmet-3',
    x: 732,
    y: 264,
    width: 70,
    height: 64,
    label: 'helmet',
    order: 5,
    tool: 'rect' as const,
    attributes: { color: ['blue'], occlusion: ['partial'] },
  },
];

const mixedCyclingPolygons = [
  {
    id: 'demo-bike-1',
    type: 'line' as const,
    points: [
      { id: 'bike-pt-1', x: 1088, y: 608 },
      { id: 'bike-pt-2', x: 1256, y: 616 },
      { id: 'bike-pt-3', x: 1412, y: 606 },
      { id: 'bike-pt-4', x: 1326, y: 726 },
      { id: 'bike-pt-5', x: 1316, y: 1068 },
      { id: 'bike-pt-6', x: 1272, y: 1102 },
      { id: 'bike-pt-7', x: 1192, y: 1044 },
      { id: 'bike-pt-8', x: 1188, y: 730 },
    ],
    label: 'bicycle',
    order: 6,
    visible: true,
    tool: 'polygon' as const,
    attributes: { bike_type: ['mtb'] },
  },
];

const mixedCyclingLines = [
  {
    id: 'demo-trail-1',
    type: 'line' as const,
    points: [
      { id: 'trail-pt-1', x: 340, y: 295 },
      { id: 'trail-pt-2', x: 590, y: 465 },
      { id: 'trail-pt-3', x: 920, y: 690 },
      { id: 'trail-pt-4', x: 1240, y: 920 },
      { id: 'trail-pt-5', x: 1495, y: 1110 },
    ],
    label: 'trail',
    order: 7,
    visible: true,
    tool: 'line' as const,
    attributes: { surface: ['dirt'] },
  },
];

const mixedCyclingPoints = [
  {
    id: 'demo-pt-hub-1',
    x: 1276,
    y: 892,
    label: 'keypoint',
    order: 8,
    tool: 'point' as const,
    attributes: { part: ['wheel_hub'] },
  },
  {
    id: 'demo-pt-plate-1',
    x: 1258,
    y: 622,
    label: 'keypoint',
    order: 9,
    tool: 'point' as const,
    attributes: { part: ['number_plate'] },
  },
];

const mixedCyclingRelations = [
  {
    id: 'demo-rel-1',
    sourceId: 'demo-helmet-1',
    targetId: 'demo-rider-1',
    label: 'wearing',
    order: 10,
    tool: 'relation' as const,
    attributes: { confidence: ['high'] },
  },
  {
    id: 'demo-rel-2',
    sourceId: 'demo-rider-1',
    targetId: 'demo-bike-1',
    label: 'riding',
    order: 11,
    tool: 'relation' as const,
    attributes: { confidence: ['high'] },
  },
  {
    id: 'demo-rel-3',
    sourceId: 'demo-helmet-2',
    targetId: 'demo-rider-2',
    label: 'wearing',
    order: 12,
    tool: 'relation' as const,
    attributes: { confidence: ['high'] },
  },
];

export function getImageExamplePreAnnotation() {
  return {
    rect: mixedCyclingRects.slice(0, 4),
    polygon: mixedCyclingPolygons,
    relation: mixedCyclingRelations.slice(0, 2),
    tag: [
      { id: 'pre-tag-scene', type: 'tag', value: { scene_type: ['outdoor_cycling'] } },
      { id: 'pre-tag-light', type: 'tag', value: { lighting: ['daylight'] } },
    ],
    text: [
      {
        id: 'pre-text-summary',
        type: 'text',
        value: { scene_summary: 'AI pre-annotated cycling race scene with helmets, riders, bike mask, and links.' },
      },
    ],
  };
}

function buildGlobalTags(t: (key: string) => string) {
  return [
    {
      key: t('demo.img.global.sceneType'),
      value: 'scene_type',
      type: 'enum' as const,
      required: false,
      options: [
        { key: t('demo.img.global.sceneCycling'), value: 'outdoor_cycling' },
        { key: t('demo.img.global.sceneRoad'), value: 'highway_road' },
        { key: t('demo.img.global.sceneAerial'), value: 'aerial_scenic' },
      ],
    },
    {
      key: t('demo.img.global.lighting'),
      value: 'lighting',
      type: 'enum' as const,
      required: false,
      options: [
        { key: t('demo.img.global.lightDay'), value: 'daylight' },
        { key: t('demo.img.global.lightOvercast'), value: 'overcast' },
      ],
    },
  ];
}

function buildGlobalTexts(t: (key: string) => string) {
  return [
    {
      key: t('demo.img.global.sceneSummary'),
      value: 'scene_summary',
      type: 'string' as const,
      stringType: 'text' as const,
      maxLength: 500,
      required: false,
      defaultValue: '',
    },
  ];
}

function buildRectLabels(t: (key: string) => string) {
  return [
    {
      color: '#22c55e',
      key: t('demo.img.helmet'),
      value: 'helmet',
      attributes: [
        {
          key: t('demo.img.attr.color'),
          value: 'color',
          type: 'enum' as const,
          required: false,
          options: [
            { key: t('demo.img.attr.colorBlack'), value: 'black' },
            { key: t('demo.img.attr.colorYellow'), value: 'yellow' },
            { key: t('demo.img.attr.colorBlue'), value: 'blue' },
          ],
        },
        {
          key: t('demo.img.attr.occlusion'),
          value: 'occlusion',
          type: 'enum' as const,
          required: false,
          options: [
            { key: t('demo.img.attr.occNone'), value: 'none' },
            { key: t('demo.img.attr.occPartial'), value: 'partial' },
          ],
        },
      ],
    },
    {
      color: '#3b82f6',
      key: t('demo.img.rider'),
      value: 'rider',
      attributes: [
        {
          key: t('demo.img.attr.bibNumber'),
          value: 'bib_number',
          type: 'string' as const,
          stringType: 'text' as const,
          maxLength: 32,
          required: false,
          defaultValue: '',
        },
        {
          key: t('demo.img.attr.posture'),
          value: 'posture',
          type: 'enum' as const,
          required: false,
          options: [
            { key: t('demo.img.attr.postureSeated'), value: 'seated' },
            { key: t('demo.img.attr.postureStanding'), value: 'standing' },
          ],
        },
      ],
    },
  ];
}

function buildPolygonLabels(t: (key: string) => string) {
  return [
    {
      color: '#a855f7',
      key: t('demo.img.bicycle'),
      value: 'bicycle',
      attributes: [
        {
          key: t('demo.img.attr.bikeType'),
          value: 'bike_type',
          type: 'enum' as const,
          required: false,
          options: [
            { key: t('demo.img.attr.bikeMtb'), value: 'mtb' },
            { key: t('demo.img.attr.bikeRoad'), value: 'road' },
          ],
        },
      ],
    },
    {
      color: '#ec4899',
      key: t('demo.img.balloon'),
      value: 'balloon',
      attributes: [
        {
          key: t('demo.img.attr.pattern'),
          value: 'pattern',
          type: 'enum' as const,
          required: false,
          options: [
            { key: t('demo.img.attr.patternStriped'), value: 'striped' },
            { key: t('demo.img.attr.patternCheckered'), value: 'checkered' },
          ],
        },
      ],
    },
  ];
}

function buildRelationLabels(t: (key: string) => string) {
  return [
    {
      color: '#10b981',
      key: t('demo.img.wearing'),
      value: 'wearing',
      attributes: [
        {
          key: t('demo.img.attr.confidence'),
          value: 'confidence',
          type: 'enum' as const,
          required: false,
          options: [
            { key: t('demo.img.attr.confHigh'), value: 'high' },
            { key: t('demo.img.attr.confMedium'), value: 'medium' },
          ],
        },
      ],
    },
    {
      color: '#f59e0b',
      key: t('demo.img.riding'),
      value: 'riding',
      attributes: [
        {
          key: t('demo.img.attr.confidence'),
          value: 'confidence',
          type: 'enum' as const,
          required: false,
          options: [
            { key: t('demo.img.attr.confHigh'), value: 'high' },
            { key: t('demo.img.attr.confMedium'), value: 'medium' },
          ],
        },
      ],
    },
  ];
}

export function getImagePresets(t: (key: string) => string): ImagePreset[] {
  const rectLabels = buildRectLabels(t);
  const polygonLabels = buildPolygonLabels(t);
  const relationLabels = buildRelationLabels(t);
  const tagConfig = buildGlobalTags(t);
  const textConfig = buildGlobalTexts(t);

  const fullConfig: NonNullable<ImageAnnotatorProps['config']> = {
    point: {
      maxPointAmount: 100,
      labels: [
        {
          color: '#06b6d4',
          key: t('demo.img.keypoint'),
          value: 'keypoint',
          attributes: [
            {
              key: t('demo.img.attr.part'),
              value: 'part',
              type: 'enum' as const,
              required: false,
              options: [
                { key: t('demo.img.attr.partWheelHub'), value: 'wheel_hub' },
                { key: t('demo.img.attr.partNumberPlate'), value: 'number_plate' },
              ],
            },
          ],
        },
        { color: '#1899fb', key: t('demo.img.eye'), value: 'eye' },
      ],
    },
    line: {
      lineType: 'line',
      minPointAmount: 2,
      maxPointAmount: 100,
      edgeAdsorptive: false,
      labels: [
        {
          color: '#ef4444',
          key: t('demo.img.trail'),
          value: 'trail',
          attributes: [
            {
              key: t('demo.img.attr.surface'),
              value: 'surface',
              type: 'enum' as const,
              required: false,
              options: [
                { key: t('demo.img.attr.surfaceDirt'), value: 'dirt' },
                { key: t('demo.img.attr.surfaceAsphalt'), value: 'asphalt' },
              ],
            },
          ],
        },
        { color: '#f97316', key: t('demo.img.lane'), value: 'lane' },
      ],
    },
    rect: {
      minWidth: 1,
      minHeight: 1,
      labels: rectLabels,
    },
    polygon: {
      lineType: 'line',
      minPointAmount: 3,
      maxPointAmount: 100,
      edgeAdsorptive: false,
      labels: polygonLabels,
    },
    cuboid: {
      labels: [{ color: '#ff6d2e', key: t('demo.img.car'), value: 'car' }],
    },
    relation: {
      labels: relationLabels,
    },
    tag: tagConfig,
    text: textConfig,
  };

  const mixedSample = {
    id: 'cycling-multi-tool',
    name: 'cycling-multi-tool',
    url: BASE + 'rect.jpg',
    meta: { width: 1715, height: 1144, rotate: 0 },
    // NOTE: geometry keys MUST precede `relation` so Relation resolves sourceId/targetId on load
    data: {
      rect: mixedCyclingRects,
      polygon: mixedCyclingPolygons,
      line: mixedCyclingLines,
      point: mixedCyclingPoints,
      cuboid: [],
      relation: mixedCyclingRelations,
      tag: [
        { id: 'demo-tag-scene', type: 'tag' as const, value: { scene_type: ['outdoor_cycling'] } },
        { id: 'demo-tag-light', type: 'tag' as const, value: { lighting: ['daylight'] } },
      ],
      text: [
        {
          id: 'demo-text-summary',
          type: 'text' as const,
          value: {
            scene_summary:
              'Three mountain bikers (#457, #380, #355) racing on a forest dirt trail with helmets, bike mask, keypoints, and relations.',
          },
        },
      ],
    },
  };

  const cuboidSample = {
    id: 'cuboid',
    name: 'cuboid',
    url: BASE + 'cuboid.jpg',
    meta: { width: 1280, height: 719, rotate: 0 },
    data: {
      line: [],
      point: [],
      rect: [],
      polygon: [],
      cuboid: [
        {
          id: '8wtj5rpk9vs',
          direction: 'front' as const,
          front: {
            tl: { x: 93.6936936936937, y: 283.8243243243243 },
            tr: { x: 573.6936936936937, y: 283.8243243243243 },
            br: { x: 573.6936936936937, y: 667.2477477477478 },
            bl: { x: 93.6936936936937, y: 667.2477477477478 },
          },
          back: {
            tl: { x: 768.7488992752151, y: 204.54504504504504 },
            tr: { x: 1181.981981981982, y: 204.54504504504504 },
            br: { x: 1181.981981981982, y: 534.6351351351351 },
            bl: { x: 768.7488992752151, y: 534.6351351351351 },
          },
          label: 'car',
          order: 1,
        },
      ],
      relation: [],
      tag: [{ id: 'cuboid-tag-1', type: 'tag' as const, value: { lighting: ['daylight'] } }],
      text: [],
    },
  };

  const splineSample = {
    id: 'polygon-spline',
    name: 'polygon-spline',
    url: BASE + 'polygon-spline.jpg',
    meta: { width: 1296, height: 864, rotate: 0 },
    data: {
      line: [],
      point: [],
      rect: [],
      polygon: balloonPolygons,
      cuboid: [],
      relation: [],
      tag: [
        { id: 'spline-tag-1', type: 'tag' as const, value: { scene_type: ['aerial_scenic'] } },
        { id: 'spline-tag-2', type: 'tag' as const, value: { lighting: ['daylight'] } },
      ],
      text: [
        {
          id: 'spline-text-1',
          type: 'text' as const,
          value: { scene_summary: 'Hot air balloons flying over coastal mountains annotated with Bezier splines.' },
        },
      ],
    },
  };

  const lineSample = {
    id: 'line',
    name: 'line',
    url: BASE + 'line.jpg',
    meta: { width: 1014, height: 564, rotate: 0 },
    data: {
      line: [
        {
          id: '72987253-b05d-4e72-b599-077ad12e6f7a',
          type: 'line' as const,
          points: [
            { id: '6d45f79a-2bfa-4cb4-a9b6-242671b1cb06', x: 579.3083757026459, y: 351.49643431684234 },
            { id: '5ce523df-7cfc-40a8-a943-b97beb742910', x: 438.4471653202616, y: 534.7180811547987 },
          ],
          label: 'lane',
          order: 1,
          visible: true,
          tool: 'line' as const,
        },
        {
          id: 'a3236966-3627-4867-a972-23cb7b53293f',
          type: 'line' as const,
          points: [
            { id: 'a808b5bf-d41c-4cd6-bae6-c4d311caa53c', x: 125.95275080625302, y: 563.5605187039135 },
            { id: 'cc8bf9c4-3915-477a-b782-352a113cdb48', x: 427.3045289506425, y: 418.35471141321773 },
            { id: '6d79a0b2-cd5e-46d4-b847-4126d26b95ea', x: 511.84215648289705, y: 368.6266952177739 },
            { id: '1c6e7e0b-5ffb-4ede-9e4a-3ea8d00b7277', x: 541.6789662001634, y: 357.68653165477616 },
          ],
          label: 'lane',
          order: 2,
          visible: true,
          tool: 'line' as const,
        },
      ],
      point: [],
      rect: [],
      polygon: [],
      cuboid: [],
      relation: [],
      tag: [{ id: 'line-tag-1', type: 'tag' as const, value: { scene_type: ['highway_road'] } }],
      text: [],
    },
  };

  const pointSample = {
    id: 'point',
    name: 'point',
    url: BASE + 'point.jpg',
    meta: { width: 1020, height: 712, rotate: 0 },
    data: {
      line: [],
      point: [
        {
          order: 1,
          id: '85fff0c3-085f-4b08-9dc9-ccdec5557cb5',
          label: 'eye',
          x: 472.63796223724546,
          y: 327.0824921433627,
          tool: 'point' as const,
        },
      ],
      rect: [],
      polygon: [],
      cuboid: [],
      relation: [],
      tag: [],
      text: [],
    },
  };

  const preAnnotationSample = {
    id: 'pre-annotation-cycling',
    name: 'pre-annotation-cycling',
    url: BASE + 'rect.jpg',
    meta: { width: 1715, height: 1144, rotate: 0 },
    data: {},
  };

  return [
    {
      id: 'multi-tool',
      label: t('playground.preset.image.multiTool'),
      description: t('playground.preset.image.multiToolDesc'),
      config: fullConfig,
      samples: [mixedSample, cuboidSample, splineSample, lineSample, pointSample],
    },
    {
      id: 'detection-attrs',
      label: t('playground.preset.image.detection'),
      description: t('playground.preset.image.detectionDesc'),
      config: {
        rect: {
          minWidth: 1,
          minHeight: 1,
          labels: rectLabels,
        },
        tag: tagConfig,
        text: textConfig,
      },
      samples: [
        {
          id: 'detection-cycling',
          name: 'detection-cycling',
          url: BASE + 'rect.jpg',
          meta: { width: 1715, height: 1144, rotate: 0 },
          data: {
            rect: mixedCyclingRects,
            tag: [
              { id: 'det-tag-scene', type: 'tag' as const, value: { scene_type: ['outdoor_cycling'] } },
              { id: 'det-tag-light', type: 'tag' as const, value: { lighting: ['daylight'] } },
            ],
            text: [
              {
                id: 'det-text-1',
                type: 'text' as const,
                value: { scene_summary: 'Shift+Right-Click any box to edit nested color, occlusion, bib, or posture.' },
              },
            ],
          },
        },
        cuboidSample,
      ],
    },
    {
      id: 'polygon-relation',
      label: t('playground.preset.image.polygonRelation'),
      description: t('playground.preset.image.polygonRelationDesc'),
      config: {
        polygon: {
          lineType: 'spline',
          minPointAmount: 3,
          maxPointAmount: 100,
          edgeAdsorptive: false,
          labels: polygonLabels,
        },
        rect: {
          minWidth: 1,
          minHeight: 1,
          labels: rectLabels,
        },
        relation: {
          labels: relationLabels,
        },
        tag: tagConfig,
        text: textConfig,
      },
      samples: [
        splineSample,
        {
          id: 'cycling-relations',
          name: 'cycling-relations',
          url: BASE + 'rect.jpg',
          meta: { width: 1715, height: 1144, rotate: 0 },
          data: {
            rect: mixedCyclingRects.slice(0, 4),
            polygon: mixedCyclingPolygons,
            relation: mixedCyclingRelations,
            tag: [{ id: 'rel-tag-1', type: 'tag' as const, value: { scene_type: ['outdoor_cycling'] } }],
            text: [],
          },
        },
      ],
    },
    {
      id: 'pre-annotation',
      label: t('playground.preset.image.preAnnotation'),
      description: t('playground.preset.image.preAnnotationDesc'),
      config: {
        rect: {
          minWidth: 1,
          minHeight: 1,
          labels: rectLabels,
        },
        polygon: {
          lineType: 'line',
          minPointAmount: 3,
          maxPointAmount: 100,
          edgeAdsorptive: false,
          labels: polygonLabels,
        },
        relation: {
          labels: relationLabels,
        },
        tag: tagConfig,
        text: textConfig,
      },
      samples: [preAnnotationSample, splineSample],
      preAnnotations: getImageExamplePreAnnotation() as ImageAnnotatorProps['preAnnotations'],
      preAnnotationLabels: {
        rect: rectLabels,
        polygon: polygonLabels,
        relation: relationLabels,
        tag: tagConfig,
        text: textConfig,
      },
    },
  ];
}
