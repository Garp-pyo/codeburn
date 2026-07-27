# 데이터 엔지니어링 학습 로드맵 & 레퍼런스 아키텍처

이 문서는 데이터 엔지니어링을 학습하고 실습 프로젝트를 만들 때 참조하는 단일 출처다.
두 부분으로 구성된다. (1) 단계별 학습 로드맵, (2) 실습 레퍼런스 아키텍처(클릭스트림 파이프라인).

---

## 1. 단계별 학습 로드맵

핵심 스택 흐름: **Python / SQL -> Kafka(수집) -> DW(저장) -> Spark(처리) -> Airflow(오케스트레이션)**

### 1단계 - 기초 프로그래밍 & SQL
- Python: 데이터 구조, 파일/API 다루기
- SQL: 쿼리, 조인, 집계, 최적화 (데이터 엔지니어의 가장 기본 도구)
- Git/GitHub, Shell(CLI) 등 기본 개발 환경

### 2단계 - 데이터 수집 (Ingestion)
- 웹/API에서 데이터 수집
- 실시간 스트리밍 수집: Kafka

### 3단계 - 데이터 저장 & 데이터 웨어하우스
- OLTP vs OLAP 개념
- 클라우드 DW: BigQuery / Redshift / Snowflake / Hive
- 분석·모델링을 위한 저장 구조 설계

### 4단계 - 대용량 데이터 처리 (Processing)
- 분산 처리 엔진 Spark (배치 + 스트리밍)
- ETL/ELT 파이프라인 구축, 데이터 변환·정제

### 5단계 - 오케스트레이션 & 자동화
- Airflow로 파이프라인 스케줄링·의존성 관리·모니터링
- 자동화된 워크플로우 운영

### 6단계 - 통합 & 실무화
- 설계 -> 수집 -> 처리 -> 저장을 하나의 파이프라인으로 연결
- 성능 최적화, 안정적 운영, 기술 선택의 트레이드오프 이해

> 일반적으로 실무 수준까지 최소 6개월 정도의 학습 기간이 권장된다.

---

## 2. 레퍼런스 아키텍처: 이커머스 클릭스트림 파이프라인

실무 발표 사례 기반. Medallion 아키텍처로 클릭스트림 로그를 분석 가능한 KPI 마트까지 연결한다.
핵심 철학: **"빠른 처리보다 정합성 우선"**, **"레이어별 품질 검증 분리"**.

### 데이터
- 이커머스 사용자 행동 이벤트 로그 (시간순)
- 핵심 이벤트 4개: 페이지 조회 / 상세 페이지 조회 / 장바구니 담기 / 구매
- 주요 컬럼: `user_id`, `session_id`, `timestamp(UTC)`, `event_type`, `product_id`
- 적재 시점 추적용 `processing_timestamp` 추가 (중복 추적·디버깅)

### 원천 데이터 문제 (왜 레이어 분리가 필요한가)
- 이벤트 타입 혼재: 이벤트마다 의미 있는 컬럼이 다름 (page_view엔 product_id 없음, 구매에만 금액 있음)
- 중복 이벤트 -> 매출 과대 집계 위험
- FK 깨짐 / product_id 누락 -> 제품별 매출 누락
- 단일 테이블 쿼리로는 "수집/정제/비즈니스 정의" 중 어디가 문제인지 구분 불가

### 파이프라인 구조

```
리플레이어 -> Kafka -> Spark Structured Streaming -> GCS(Parquet)
   -> BigQuery External Table -> Bronze -> Silver -> Gold -> Looker
                                    (Airflow 오케스트레이션 + DBT 품질 게이트 + Slack 알림)
```

1. **Ingestion & Streaming**: 리플레이어로 이벤트를 실시간처럼 재생 -> Kafka 토픽 -> Spark Structured Streaming이 읽어 파일 단위 변환 (이 구간은 수동 실행)
2. **Landing & Connection**: Spark 결과를 GCS에 Parquet로 적재 -> BigQuery는 External Table로 연결 (파일 레이크를 별도로 두어 재처리·검증 용이)
3. **BigQuery Medallion**: Bronze / Silver / Gold

### 레이어별 역할과 Materialization 전략

| 레이어 | 역할 | 전략 |
|---|---|---|
| Bronze | 원천 최대한 그대로 보존(불변성), append-only, `processing_timestamp`로 최신만 적재 | Incremental |
| Silver | 정제·표준화: JSON 파싱, 이벤트 타입 화이트리스트 필터링, 타임스탬프 표준화, 중복 제거, product master 조인으로 FK 무결성 검증(깨지면 null) | Table (Full Refresh) |
| Gold | 바로 소비 가능한 KPI 마트만 존재 | KPI 마트=Table, 퍼널/이벤트용=Incremental |

- **Table**: 매 실행 전체 재계산, 가장 단순하고 일관성 강력
- **Incremental**: 신규 데이터만 처리, 대량 로그에 효율적, 파티션 기반 누적
- **View**: 데이터 저장 없이 쿼리 정의만 관리, 중간 로직/조인 캡슐화

### 품질 게이트 (DBT 테스트)
- Silver -> Gold 승격 전 품질 게이트로 사용
- 기본 테스트: `unique`, `not_null`, `relationships`
- 하나라도 실패 시 파이프라인 중단
- 커스텀 비즈니스 규칙(예: 매출 금액 >= 0) 및 "한 유저가 하루 100종 구매는 비현실적" 같은 이상치 검증은 SQL/데이터 품질 도구로 보완

### Gold 마트 (목적 분리)
- **비즈니스 분석 마트**
  - `gold_funnel_daily`: 전사 퍼널 (조회->상세->장바구니->구매) 단계별 세션 전환율
  - `gold_product_daily`: 상품 단위 (조회는 많은데 구매로 안 이어지는 상품 탐지)
- **DQ(Data Quality) 마트**: 룰값·유니크·product master 존재 여부 등 통과 비율 스코어카드
  - "데이터가 이상해 보인다"(이상치)와 "데이터가 틀렸다"(오류)를 구분

### 오케스트레이션 (Airflow)
- Airflow는 적재 전체가 아니라 DBT 작업을 정해진 순서·시점에 실행하는 오케스트레이터
- Bronze 적재 후 -> Airflow -> DBT 실행 -> Silver -> Gold 순차
- 성공 시 Slack 알림 + Looker 대시보드 자동 업데이트(차트 링크 Slack 전송)
- `start_date`/`end_date`로 실행 기간 제한, `notify` 파라미터로 알림 과다 방지

### 향후 확장
1. 실시간 스트리밍 실제 구현
2. Freshness(신선도) 테스트 자동화 -> 데이터 지연을 품질 지표화
3. Monotonicity(단조성) 테스트 추가 (누적값 단조 증가 검증)
4. 모니터링 도구(데이터독 등) 연결로 실행 메트릭 관찰

---

## 3. 로컬 실습 대체 스택 (클라우드 없이 시작하기)

클라우드 계정 없이 위 아키텍처를 축소해 연습할 때:
- **DW/쿼리 엔진**: DuckDB (BigQuery 대체)
- **변환/테스트**: dbt-core + dbt-duckdb
- **오케스트레이션**: Airflow (로컬) 또는 간단히 cron/Python 스크립트로 시작
- **스트리밍**: Kafka + Spark는 docker compose로 로컬 구성

`.claude/settings.local.json`에 위 툴체인(`python`, `dbt`, `duckdb`, `docker`, `bq`, `gcloud` 등) 실행 권한이 미리 허용되어 있어 실습 시 권한 프롬프트 없이 진행할 수 있다.
