from rest_framework import views, permissions, status
from rest_framework.response import Response
from .services import (
    CreditScoringService,
    DemandForecastService,
    TillAnomalyService,
    CustomerSegmentationService,
    PriceElasticityService,
    CashCliffForecastService,
    AutonomousAgentService,
    PartnerPortalService,
    AICFOBriefingService,
    MonteCarloLoanSimulatorService,
    POSReconciliationService,
)


def _check_apprentice_locked(request):
    from users.views import is_user_apprentice_locked
    if getattr(request, 'user', None) and request.user.is_authenticated and is_user_apprentice_locked(request.user):
        return Response(
            {"error": "Staff/Apprentice Mode is active. Owner financial analytics are locked."},
            status=status.HTTP_403_FORBIDDEN,
        )
    return None


class CreditScoreAnalyticsView(views.APIView):
    """
    Returns algorithmic credit score (300-850), risk tier, breakdown, and loan eligibility.
    """
    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = 'analytics_ml'

    def get(self, request):
        blocked = _check_apprentice_locked(request)
        if blocked:
            return blocked
        try:
            result = CreditScoringService.calculate_credit_score(request.user)
            return Response(result, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"error": f"Failed to compute credit score: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class DemandForecastAnalyticsView(views.APIView):
    """
    Returns time-series inventory velocity, days of stock remaining, and reorder projections.
    """
    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = 'analytics_ml'

    def get(self, request):
        try:
            result = DemandForecastService.forecast_inventory(request.user)
            return Response({"forecasts": result}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"error": f"Failed to compute demand forecast: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class TillAnomalyAnalyticsView(views.APIView):
    """
    Returns unsupervised Isolation Forest outlier analysis for petty cash and till variances.
    """
    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = 'analytics_ml'

    def get(self, request):
        blocked = _check_apprentice_locked(request)
        if blocked:
            return blocked
        try:
            result = TillAnomalyService.detect_anomalies(request.user)
            return Response(result, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"error": f"Failed to run anomaly detector: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class CustomerSegmentationAnalyticsView(views.APIView):
    """
    Returns Scikit-Learn / RFM customer cohorts (Champions, At-Risk, Regulars, Prospects).
    """
    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = 'analytics_ml'

    def get(self, request):
        try:
            result = CustomerSegmentationService.segment_customers(request.user)
            return Response(result, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"error": f"Failed to compute RFM segments: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class PriceElasticityAnalyticsView(views.APIView):
    """
    Returns Ordinary Least Squares Price Elasticity of Demand (PED) & Margin recommendations.
    """
    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = 'analytics_ml'

    def get(self, request):
        blocked = _check_apprentice_locked(request)
        if blocked:
            return blocked
        try:
            result = PriceElasticityService.calculate_price_elasticity(request.user)
            return Response(result, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"error": f"Failed to compute price elasticity: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class ComprehensiveMLOverviewView(views.APIView):
    """
    Consolidated single-request ML & AI OS intelligence dashboard payload.
    Includes SmartScore™ Credit Rating + IFRS-9 Risk (PD%, ECL, DSCR), Ridge Demand Forecaster,
    Isolation Forest Till Scanner, RFM Customer Cohorts, OLS Price Elasticity, 14-Day Cash Cliff Predictor,
    Autonomous AI Agents, AI CFO Audio Briefing, and Monte Carlo Loan Simulator.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        blocked = _check_apprentice_locked(request)
        if blocked:
            return blocked

        from django.core.cache import cache
        cache_key = f"ml_overview_{request.user.id}"
        cached_data = cache.get(cache_key)
        if cached_data is not None:
            return Response(cached_data, status=status.HTTP_200_OK)

        try:
            credit = CreditScoringService.calculate_credit_score(request.user)
            forecasts = DemandForecastService.forecast_inventory(request.user)
            anomalies = TillAnomalyService.detect_anomalies(request.user)
            segments = CustomerSegmentationService.segment_customers(request.user)
            elasticity = PriceElasticityService.calculate_price_elasticity(request.user)
            cash_cliff = CashCliffForecastService.predict_cash_runway(request.user)
            ai_agents = AutonomousAgentService.get_active_directives(
                request.user, credit, forecasts, anomalies, cash_cliff
            )
            cfo_briefing = AICFOBriefingService.generate_daily_briefing(
                request.user, credit, forecasts, cash_cliff
            )
            loan_simulation = MonteCarloLoanSimulatorService.simulate_loan_impact(
                request.user,
                loan_amount_ngn=float(credit.get("recommended_loan_limit_ngn", 1500000)),
                annual_interest_rate_pct=9.0,
                tenor_months=12,
            )

            payload = {
                "credit": credit,
                "forecasts": forecasts,
                "anomalies": anomalies,
                "segments": segments,
                "elasticity": elasticity,
                "cash_cliff": cash_cliff,
                "ai_agents": ai_agents,
                "cfo_briefing": cfo_briefing,
                "loan_simulation": loan_simulation,
            }
            cache.set(cache_key, payload, timeout=600)
            return Response(payload, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"error": f"ML pipeline error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class UnderwritingReportDataView(views.APIView):
    """
    Returns complete certified underwriting dossier data including cryptographic
    verification checksum, business credentials, 14-day cash runway, and bank assessment grades.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        blocked = _check_apprentice_locked(request)
        if blocked:
            return blocked
        import hashlib
        from datetime import datetime
        from users.models import UserCompliance
        from marketplace.models import VendorVerification

        user = request.user
        credit = CreditScoringService.calculate_credit_score(user)
        anomalies = TillAnomalyService.detect_anomalies(user)
        cash_cliff = CashCliffForecastService.predict_cash_runway(user)

        comp = UserCompliance.objects.filter(user=user).first()
        vendor = VendorVerification.objects.filter(user=user).first()

        business_name = getattr(user, 'business_name', '') or user.username
        cac_number = getattr(vendor, 'cac_number', '') if vendor else 'UNVERIFIED'
        if comp and comp.business_reg_completed and cac_number == 'UNVERIFIED':
            cac_number = 'RC/BN VERIFIED'

        now_str = datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S UTC')
        verification_hash = CreditScoringService.generate_dossier_signature(user.id, credit['credit_score'])

        return Response({
            "dossier_id": f"SBC-UW-{user.id:05d}",
            "verification_hash": verification_hash,
            "verification_url": f"/api/analytics-ml/verify-dossier/SBC-UW-{user.id:05d}/?hash={verification_hash}",
            "issued_at": now_str,
            "business_info": {
                "business_name": business_name,
                "owner_name": user.get_full_name() or user.username,
                "email": user.email,
                "phone": getattr(user, 'phone', 'N/A'),
                "cac_number": cac_number,
                "is_cac_verified": credit['metrics']['cac_verified'],
            },
            "underwriting_assessment": {
                "credit_score": credit['credit_score'],
                "rating_tier": credit['rating_tier'],
                "risk_level": credit['risk_level'],
                "bank_recommendation": credit['bank_recommendation'],
                "recommended_loan_limit_ngn": credit.get('recommended_loan_limit_ngn', 500000),
                "ifrs9_risk": credit.get('ifrs9_risk', {}),
                "breakdown": credit['breakdown'],
                "explainability": credit.get('explainability', {}),
                "metrics": credit['metrics'],
                "till_integrity_score": anomalies.get('integrity_score', 100),
                "fraud_risk_status": anomalies.get('status', 'SECURE'),
                "cash_runway_days": cash_cliff.get('runway_days', 90),
                "daily_net_velocity": cash_cliff.get('daily_net_velocity', 0),
                "fuel_gen_burn_pct": cash_cliff.get('fuel_gen_burn_pct', 0),
            },
            "target_institutions": [
                "Bank of Industry (BOI) & Development Bank of Nigeria (DBN)",
                "FCMB SheVentures / Access Bank W Initiative / Sterling OneWoman",
                "NIRSAL Microfinance Bank (NMFB) & LSETF / AEA Abuja",
                "SMEDAN / NACCIMA Youth Entrepreneurs (NYE) / NITDA / NASENI",
                "Tony Elumelu Foundation (TEF) & Tier-1 Commercial Banks",
            ],
            "verifier_statement": "This report is algorithmically compiled from continuous, tamper-evident daily ledger logs, Isolation Forest fraud auditing, persisted Scikit-Learn RandomForest IFRS-9 PD/ECL modeling, and compliance verification on the SmartBiz Coach AI Operating System."
        }, status=status.HTTP_200_OK)


class VerifyUnderwritingDossierView(views.APIView):
    """
    Public Institutional Lender / Microfinance Bank Verification Endpoint.
    Allows loan officers (BOI, NIRSAL MFB, FCMB SheVentures, LSETF, SMEDAN) to verify
    a merchant's underwriting dossier ID (`SBC-UW-00001`) and cryptographic HMAC signature.
    """
    permission_classes = [permissions.AllowAny]

    def get(self, request, dossier_id: str):
        import re
        from django.contrib.auth import get_user_model
        from brand.models import BrandIdentity

        clean_id = (dossier_id or "").strip().upper()
        m = re.match(r"^(?:SBC-UW-|MSME-DB-)?0*(\d+)$", clean_id)
        if not m:
            return Response(
                {"verified": False, "error": "Invalid dossier ID format. Expected SBC-UW-XXXXX."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user_id = int(m.group(1))
        User = get_user_model()
        user = User.objects.filter(pk=user_id).first()
        if not user:
            return Response(
                {"verified": False, "error": f"No registered merchant found for dossier {clean_id}."},
                status=status.HTTP_404_NOT_FOUND,
            )

        credit = CreditScoringService.calculate_credit_score(user)
        anomalies = TillAnomalyService.detect_anomalies(user)
        brand = BrandIdentity.objects.filter(user=user).first()
        business_name = (getattr(brand, 'business_name', None) if brand else None) or getattr(user, 'business_name', None) or user.username

        import hmac
        expected_hash = CreditScoringService.generate_dossier_signature(user.id, credit['credit_score'])
        provided_hash = (request.query_params.get('hash') or '').strip().upper()
        if not provided_hash:
            return Response({
                "verified": False,
                "dossier_id": f"SBC-UW-{user.id:05d}",
                "signature_status": "MISSING_VERIFICATION_HASH",
                "error": "A cryptographic verification ?hash= parameter is required."
            }, status=status.HTTP_403_FORBIDDEN)

        signature_match = hmac.compare_digest(provided_hash, expected_hash.upper())
        if not signature_match:
            return Response({
                "verified": False,
                "dossier_id": f"SBC-UW-{user.id:05d}",
                "signature_status": "HASH_MISMATCH_OR_SCORE_UPDATED",
                "error": "Dossier signature mismatch. Ask the merchant for a fresh underwriting link."
            }, status=status.HTTP_403_FORBIDDEN)

        return Response({
            "verified": True,
            "dossier_id": f"SBC-UW-{user.id:05d}",
            "signature_status": "CRYPTOGRAPHICALLY_VALID",
            "merchant_summary": {
                "business_name": business_name,
                "cac_verified": credit['metrics']['cac_verified'],
                "active_trading_days_30d": credit['metrics']['active_trading_days_30d'],
                "total_sales_logged": credit['metrics']['total_sales_logged'],
            },
            "credit_assessment": {
                "credit_score": credit['credit_score'],
                "rating_tier": credit['rating_tier'],
                "risk_level": credit['risk_level'],
                "recommended_loan_limit_ngn": credit['recommended_loan_limit_ngn'],
                "ifrs9_risk": credit['ifrs9_risk'],
                "explainability": credit.get('explainability', {}),
                "till_integrity_score": anomalies.get('integrity_score', 100),
            },
        }, status=status.HTTP_200_OK)


class PartnerPortalDataView(views.APIView):
    """
    Institutional Partner Intelligence & Loan Underwriting Terminal API.
    Restricted strictly to authenticated platform staff / partner administrators.
    """
    permission_classes = [permissions.IsAdminUser]

    def get(self, request):
        try:
            mode = request.query_params.get('mode', 'HYBRID')
            data = PartnerPortalService.get_partner_intelligence(request.user, mode=mode)
            return Response(data, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"error": f"Partner portal error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class MonteCarloLoanSimulatorView(views.APIView):
    """
    Upgrade 5: Interactive 1,000-Run Monte Carlo Cashflow & Loan Repayment Simulator API.
    """
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        try:
            req_user = request.user if getattr(request, 'user', None) and request.user.is_authenticated else None
            loan_amount = float(request.data.get('loan_amount_ngn', 2000000))
            rate = float(request.data.get('annual_interest_rate_pct', 9.0))
            tenor = int(request.data.get('tenor_months', 12))
            gmv_override = float(request.data.get('monthly_gmv_override', 0))
            res = MonteCarloLoanSimulatorService.simulate_loan_impact(
                req_user, loan_amount, rate, tenor, gmv_override
            )
            return Response(res, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)


class POSReconciliationView(views.APIView):
    """
    Upgrade 4: AI Bank Alert & POS Terminal Slip Reconciliation Engine API.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        blocked = _check_apprentice_locked(request)
        if blocked:
            return blocked
        try:
            raw_text = str(request.data.get('raw_alert_text', ''))
            res = POSReconciliationService.reconcile_alerts(request.user, raw_text)
            return Response(res, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)


