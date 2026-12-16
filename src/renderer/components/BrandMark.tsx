import svg from "../../../assets/icon/icon.svg";

const icon = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
export function BrandMark({size = 36}: {size?:number}) {
  return <img src={icon} alt="" draggable={false} width={size} height={size} />;
}
