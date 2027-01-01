/** 국기. 장소 번호는 국내(KR-26)든 해외 도시(JP-TOKYO)든 나라 코드 두 글자로 시작한다. */
export default function Flag({ placeId }: { placeId: string }) {
  const country = placeId.slice(0, 2).toLowerCase()
  return <img className="flag" src={`/flags/${country}.svg`} alt="" />
}
