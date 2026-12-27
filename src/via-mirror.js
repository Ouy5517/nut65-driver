'use strict';

// 调整本地镜像的候选键显示和桌面主题，原始构建产物仍可直接同步。
function styleViaBundle(source) {
  const keyLabel = /(const\{code:(\w+),title:\w+,name:(\w+)\}=\w+;return jsx\(Keycode,\{.{0,360}?children:jsx\(KeycodeContent,\{children:)(\w+\(\3\))/;
  const searchMessage = /("data-tid":"loading-message",)(children:\w+\((\w+)\.isSearching\?)/;
  const stage = /linear-gradient\(30deg, rgba\(150,150,150,1\) 10%,\$\{getDarkenedColor\(\w+\.\$color\)\} 50%, rgba\(150,150,150,1\) 90%\)/;
  const canvas = /(CanvasRouter=\(\)=>\{.{0,2000}?const\[(\w+)\]=useLocation\(\).{0,2000}?return jsx\(Fragment,\{children:jsx\("div",\{)style:\{height:500,/;
  const stageOverlay = /(ConfigureFlexCell=styled\(SinglePaneFlexCell\)`\s*pointer-events: none;\s*)height: 500px;/;
  const layerOffset = /(Container\$\d+=styled\.div`\s*position: relative;\s*left: 0px;\s*font-weight: 400;\s*)top: -220px;/;
  const layerButton = /(jsx\(LayerButton,\{\$selected:(\w+)===\w+,)(onClick:)/;
  const toolbar = /(CategoryIconContainer=styled\.span`\s*position: relative;\s*color: )var\(--color_inside-accent\);/;
  const shell = /((?:OuterCase|InnerCase)=styled\.div`\s*background: )(\$\{\w+=>\w+\.background\})(;)/g;
  const sectionLabel = /(jsx\("h3",\{style:\{margin:"5px 0px 5px 35px",color:)"var\(--color_accent\)"/;

  return source
    .replace(keyLabel, (_, start, code, name, translate) => start + '/^KC_[A-Z]$/.test(' + code + ')?' + name + ':' + translate)
    .replace(searchMessage, '$1"data-nut-searching":$3.isSearching?"true":undefined,$2')
    .replace(stage, 'var(--nut-via-stage, $&)')
    .replace(canvas, '$1"data-nut-canvas":"2d","data-nut-keymap-stage":$2==="/"?"true":undefined,style:{height:"var(--nut-via-keyboard-height, 500px)",')
    .replace(/(jsx\(KeyboardGroupContainer,\{ref:\w+,)(children:jsx\(Keyboards)/, '$1"data-nut-keyboard":true,$2')
    .replace(stageOverlay, '$1height: var(--nut-via-keyboard-height, 500px);')
    .replace(layerOffset, '$1top: var(--nut-via-layer-offset, -220px);')
    .replace(layerButton, '$1"data-nut-layer":$2,$3')
    .replace(toolbar, '$1$${e=>e.$selected?"var(--color_inside-accent)":"var(--nut-via-toolbar-icon, var(--color_inside-accent))"};')
    .replace(shell, '$1var(--nut-via-keyboard-case, $2)$3')
    .replace(sectionLabel, '$1"var(--nut-via-section-heading, var(--color_accent))"');
}

module.exports = {styleViaBundle};
