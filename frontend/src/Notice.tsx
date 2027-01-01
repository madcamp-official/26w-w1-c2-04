/** 목록과 상세가 함께 쓰는 로딩·오류 안내. */
export default function Notice({ failed, retry }: { failed: boolean; retry: () => void }) {
  if (!failed) return <p className="notice" role="status">불러오는 중입니다.</p>
  return (
    <div className="notice" role="alert">
      <p>불러오지 못했습니다.</p>
      <button onClick={retry}>다시 시도</button>
    </div>
  )
}
