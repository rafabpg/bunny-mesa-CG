export default /* wgsl */ `
struct Uniforms {
  model : mat4x4f,
  view : mat4x4f,
  projection : mat4x4f,
  normalMatrix : mat4x4f,
  lightPositions : array<vec4f, 2>,
  ambient : vec4f,
  diffuse : vec4f,
  specular : vec4f,
  lightParams : vec4f,
};

@group(0) @binding(0) var<uniform> uniforms : Uniforms;

@fragment
fn main(
  @location(0) color : vec4f,
  @location(1) viewPosition : vec3f,
  @location(2) viewNormal : vec3f,
) -> @location(0) vec4f {
  let normal = normalize(viewNormal);
  let cameraDir = normalize(-viewPosition);

  // Ambient and diffuse light retain the material color; highlights stay white.
  let ambientColor = uniforms.ambient.a * uniforms.ambient.rgb * color.rgb;
  var litColor = ambientColor;

  for (var i = 0; i < 2; i++) {
    let viewLightPosition = uniforms.view * uniforms.lightPositions[i];
    let lightDir = normalize(viewLightPosition.xyz - viewPosition);

    let diffuseFactor = max(0.0, dot(lightDir, normal));
    let halfVector = normalize(lightDir + cameraDir);
    let specularFactor = pow(max(0.0, dot(halfVector, normal)), uniforms.lightParams.x);

    let diffuseColor = diffuseFactor * uniforms.diffuse.a * uniforms.diffuse.rgb * color.rgb;
    let specularColor = select(vec3f(0.0),
      specularFactor * uniforms.specular.a * uniforms.specular.rgb, diffuseFactor > 0.0);
    litColor += diffuseColor + specularColor;
  }

  return vec4f(litColor, 1.0);
}
`;
