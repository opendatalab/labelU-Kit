/**
 * GLSL ES 3.00 Shader 集合（WebGL2）：
 * 1. IMAGE: 底图分块纹理 + 亮度/对比度/饱和度（对齐 CSS filter 曲线）
 * 2. RECT_SDF: 实例化矩形（填充 + 屏幕等宽描边 + 解析抗锯齿）
 * 3. POINT_SDF: 实例化圆点/控制点（填充 + 屏幕等宽描边 + 解析抗锯齿）
 * 4. TRIANGLE_FILL: 多边形三角剖分填充 & 箭头三角形
 * 5. POLYLINE: 屏幕空间法线挤出等宽线段 + 虚线/点线 + 边缘抗锯齿
 * 6. TEXT_ATLAS: 实例化文本图集 Quad（支持任意旋转与预乘 Alpha 混合）
 */

export const IMAGE_VERTEX_SHADER = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;

uniform vec2 u_resolution;

out vec2 v_uv;

void main() {
  vec2 clip = (a_pos / u_resolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_uv = a_uv;
}
`;

export const IMAGE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_uv;

uniform sampler2D u_texture;
uniform float u_brightness;
uniform float u_contrast;
uniform float u_saturation;

out vec4 outColor;

void main() {
  vec4 tex = texture(u_texture, v_uv);
  vec3 rgb = tex.rgb;
  // Brightness
  rgb *= u_brightness;
  // Contrast (CSS Filter Effects Level 1)
  rgb = (rgb - 0.5) * u_contrast + 0.5;
  // Saturation (Rec.709 luminance)
  float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  rgb = mix(vec3(lum), rgb, u_saturation);
  outColor = vec4(clamp(rgb, 0.0, 1.0), tex.a);
}
`;

export const RECT_SDF_VERTEX_SHADER = `#version 300 es
precision highp float;

// Unit quad corner in [0, 1] x [0, 1]
layout(location = 0) in vec2 a_quad;
// Per-instance: (x, y, width, height) in logical CSS pixels
layout(location = 1) in vec4 a_bounds;
// Per-instance fill RGBA
layout(location = 2) in vec4 a_fill;
// Per-instance stroke RGBA
layout(location = 3) in vec4 a_stroke;
// Per-instance: (strokeWidth, opacity)
layout(location = 4) in vec2 a_params;

uniform vec2 u_resolution;

out vec2 v_localPos;
out vec2 v_halfSize;
out vec4 v_fill;
out vec4 v_stroke;
out float v_strokeWidth;
out float v_opacity;

void main() {
  float strokeW = a_params.x;
  float margin = strokeW * 0.5 + 2.0;

  vec2 size = max(a_bounds.zw, vec2(0.0));
  vec2 expandedSize = size + vec2(margin * 2.0);
  vec2 origin = a_bounds.xy - vec2(margin);
  vec2 px = origin + a_quad * expandedSize;

  vec2 clip = (px / u_resolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);

  vec2 center = a_bounds.xy + size * 0.5;
  v_localPos = px - center;
  v_halfSize = size * 0.5;
  v_fill = a_fill;
  v_stroke = a_stroke;
  v_strokeWidth = strokeW;
  v_opacity = a_params.y;
}
`;

export const RECT_SDF_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_localPos;
in vec2 v_halfSize;
in vec4 v_fill;
in vec4 v_stroke;
in float v_strokeWidth;
in float v_opacity;

uniform float u_dpr;

out vec4 outColor;

void main() {
  vec2 d = abs(v_localPos) - v_halfSize;
  float dist = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);

  float aa = max(0.5 / u_dpr, 0.35);

  float fillCov = 1.0 - smoothstep(-aa, aa, dist);
  float halfStroke = v_strokeWidth * 0.5;
  float strokeCov = (v_strokeWidth > 0.001)
    ? (1.0 - smoothstep(halfStroke - aa, halfStroke + aa, abs(dist)))
    : 0.0;

  // Match Rect.shape.ts: stroke() then fill() (fill composites over stroke)
  vec4 strokeCol = vec4(v_stroke.rgb, v_stroke.a * strokeCov);
  vec4 fillCol = vec4(v_fill.rgb, v_fill.a * fillCov);

  float outA = fillCol.a + strokeCol.a * (1.0 - fillCol.a);
  if (outA <= 0.0005) {
    discard;
  }
  vec3 outRgb = (fillCol.rgb * fillCol.a + strokeCol.rgb * strokeCol.a * (1.0 - fillCol.a)) / outA;
  outColor = vec4(outRgb, outA * v_opacity);
}
`;

export const POINT_SDF_VERTEX_SHADER = `#version 300 es
precision highp float;

// Unit quad corner in [-1, 1] x [-1, 1]
layout(location = 0) in vec2 a_quad;
// Per-instance: (cx, cy, radius)
layout(location = 1) in vec3 a_centerRadius;
// Per-instance fill RGBA
layout(location = 2) in vec4 a_fill;
// Per-instance stroke RGBA
layout(location = 3) in vec4 a_stroke;
// Per-instance: (strokeWidth, opacity)
layout(location = 4) in vec2 a_params;

uniform vec2 u_resolution;

out vec2 v_localPos;
out float v_radius;
out vec4 v_fill;
out vec4 v_stroke;
out float v_strokeWidth;
out float v_opacity;

void main() {
  float radius = max(a_centerRadius.z, 0.0);
  float strokeW = a_params.x;
  float extent = radius + strokeW * 0.5 + 2.0;

  vec2 localPos = a_quad * extent;
  vec2 px = a_centerRadius.xy + localPos;

  vec2 clip = (px / u_resolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);

  v_localPos = localPos;
  v_radius = radius;
  v_fill = a_fill;
  v_stroke = a_stroke;
  v_strokeWidth = strokeW;
  v_opacity = a_params.y;
}
`;

export const POINT_SDF_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_localPos;
in float v_radius;
in vec4 v_fill;
in vec4 v_stroke;
in float v_strokeWidth;
in float v_opacity;

uniform float u_dpr;

out vec4 outColor;

void main() {
  float dist = length(v_localPos) - v_radius;
  float aa = max(0.75 / u_dpr, 0.45);

  float fillCov = 1.0 - smoothstep(-aa, aa, dist);
  float halfStroke = v_strokeWidth * 0.5;
  float strokeCov = (v_strokeWidth > 0.001)
    ? (1.0 - smoothstep(halfStroke - aa, halfStroke + aa, abs(dist)))
    : 0.0;

  vec4 strokeCol = vec4(v_stroke.rgb, v_stroke.a * strokeCov);
  vec4 fillCol = vec4(v_fill.rgb, v_fill.a * fillCov);

  float outA = fillCol.a + strokeCol.a * (1.0 - fillCol.a);
  if (outA <= 0.0005) {
    discard;
  }
  vec3 outRgb = (fillCol.rgb * fillCol.a + strokeCol.rgb * strokeCol.a * (1.0 - fillCol.a)) / outA;
  outColor = vec4(outRgb, outA * v_opacity);
}
`;

export const TRIANGLE_FILL_VERTEX_SHADER = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec4 a_color;

uniform vec2 u_resolution;

out vec4 v_color;

void main() {
  vec2 clip = (a_pos / u_resolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_color = a_color;
}
`;

export const TRIANGLE_FILL_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec4 v_color;

out vec4 outColor;

void main() {
  if (v_color.a <= 0.0005) {
    discard;
  }
  outColor = v_color;
}
`;

export const POLYLINE_VERTEX_SHADER = `#version 300 es
precision highp float;

// Screen-space extruded vertex position
layout(location = 0) in vec2 a_pos;
// (perpDist, halfWidth, arcLength, dashOn)
layout(location = 1) in vec4 a_metrics;
// (dashPeriod, unused)
layout(location = 2) in float a_dashPeriod;
// RGBA (with opacity already multiplied into alpha)
layout(location = 3) in vec4 a_color;

uniform vec2 u_resolution;

out float v_perpDist;
out float v_halfWidth;
out float v_arcLen;
out float v_dashOn;
out float v_dashPeriod;
out vec4 v_color;

void main() {
  vec2 clip = (a_pos / u_resolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);

  v_perpDist = a_metrics.x;
  v_halfWidth = a_metrics.y;
  v_arcLen = a_metrics.z;
  v_dashOn = a_metrics.w;
  v_dashPeriod = a_dashPeriod;
  v_color = a_color;
}
`;

export const POLYLINE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in float v_perpDist;
in float v_halfWidth;
in float v_arcLen;
in float v_dashOn;
in float v_dashPeriod;
in vec4 v_color;

uniform float u_dpr;

out vec4 outColor;

void main() {
  float aa = max(0.75 / u_dpr, 0.4);
  float edgeAlpha = 1.0 - smoothstep(max(0.0, v_halfWidth - aa), v_halfWidth + aa, abs(v_perpDist));

  float dashAlpha = 1.0;
  if (v_dashPeriod > 0.001) {
    float phase = mod(v_arcLen, v_dashPeriod);
    dashAlpha = step(phase, v_dashOn);
  }

  float alpha = v_color.a * edgeAlpha * dashAlpha;
  if (alpha <= 0.0005) {
    discard;
  }
  outColor = vec4(v_color.rgb, alpha);
}
`;

export const TEXT_ATLAS_VERTEX_SHADER = `#version 300 es
precision highp float;

// Unit quad centered at origin: [-0.5, 0.5] x [-0.5, 0.5]
layout(location = 0) in vec2 a_quad;
// Per-instance: (centerX, centerY, logicalWidth, logicalHeight)
layout(location = 1) in vec4 a_rect;
// Per-instance: (u0, v0, u1, v1)
layout(location = 2) in vec4 a_uvRect;
// Per-instance: (rotationRadians, opacity)
layout(location = 3) in vec2 a_rotAlpha;

uniform vec2 u_resolution;

out vec2 v_uv;
out float v_opacity;

void main() {
  vec2 local = a_quad * a_rect.zw;
  float rot = a_rotAlpha.x;
  float c = cos(rot);
  float s = sin(rot);
  vec2 rotated = vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  vec2 px = a_rect.xy + rotated;

  vec2 clip = (px / u_resolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);

  vec2 uvFactor = a_quad + 0.5;
  v_uv = mix(a_uvRect.xy, a_uvRect.zw, uvFactor);
  v_opacity = a_rotAlpha.y;
}
`;

export const TEXT_ATLAS_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_uv;
in float v_opacity;

uniform sampler2D u_atlas;

out vec4 outColor;

void main() {
  // Atlas textures are uploaded with UNPACK_PREMULTIPLY_ALPHA_WEBGL = true
  vec4 tex = texture(u_atlas, v_uv);
  if (tex.a <= 0.001) {
    discard;
  }
  outColor = tex * v_opacity;
}
`;
