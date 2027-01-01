/** 지도 왼쪽 아래의 범례 */
export default function Legend() {
  return (
    <div className="map-box legend" aria-label="범례">
      <div>
        <h3>사건 수</h3>
        <ul>
          {['많음', '보통', '적음'].map((name, i) => (
            <li key={name}>
              <i className="sample" style={{ width: 34 - i * 9, height: 34 - i * 9 }} />
              {name}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3>낮·밤 영역</h3>
        <p>
          <i className="day" /> 낮
        </p>
        <p>
          <i className="night" /> 밤
        </p>
      </div>
    </div>
  )
}
