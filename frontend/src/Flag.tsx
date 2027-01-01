import { useState } from 'react'

/**
 * 국기나 국내 지역의 마크. 장소 번호가 KR-26350이면 시군구(KR-26350), 시도(KR-26), 나라(kr) 순으로
 * 찾아, 그림이 없으면 다음 것을 보여 준다. 해외 도시(JP-TOKYO)는 그 나라의 국기가 나온다.
 */
export default function Flag({ placeId }: { placeId: string }) {
  const [missing, setMissing] = useState(0) // 찾지 못한 그림의 수
  const country = `/flags/${placeId.slice(0, 2).toLowerCase()}.svg`
  const marks = placeId.startsWith('KR-') ? [`/marks/${placeId}.webp`, `/marks/${placeId.slice(0, 5)}.webp`] : []
  const images = [...marks, country]
  return <img className="flag" src={images[missing]} alt="" onError={() => setMissing(missing + 1)} />
}
