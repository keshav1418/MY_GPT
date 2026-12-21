from django.test import TestCase
from rest_framework.test import APIClient


class MyGPTApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_health_endpoint(self):
        res = self.client.get("/api/health/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["status"], "ok")

    def test_plans_endpoint(self):
        res = self.client.get("/api/plans/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.data), 3)

    def test_signup_bootstrap_and_logout(self):
        signup = self.client.post(
            "/api/auth/signup/",
            {"name": "Test User", "email": "testuser@example.com", "password": "strong-test-password-123"},
            format="json",
        )
        self.assertEqual(signup.status_code, 201)
        token = signup.data["token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

        boot = self.client.get("/api/bootstrap/")
        self.assertEqual(boot.status_code, 200)
        self.assertEqual(boot.data["user"]["email"], "testuser@example.com")

        logout = self.client.post("/api/auth/logout/")
        self.assertEqual(logout.status_code, 200)

    def test_projects_and_plugins_flow(self):
        auth = self.client.post("/api/auth/oauth/", {"provider": "google", "email": "flow@example.com"}, format="json")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {auth.data['token']}")

        created = self.client.post("/api/projects/", {"name": "Research"}, format="json")
        self.assertEqual(created.status_code, 201)

        toggled = self.client.post("/api/plugins/web-search/toggle/")
        self.assertEqual(toggled.status_code, 200)
        self.assertTrue(toggled.data["installed"])

    def test_payment_order_and_verification(self):
        auth = self.client.post("/api/auth/oauth/", {"provider": "google", "email": "billing@example.com"}, format="json")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {auth.data['token']}")

        order_res = self.client.post("/api/payments/create-order/", {"plan_id": "pro"}, format="json")
        self.assertEqual(order_res.status_code, 201)
        verify_res = self.client.post(
            "/api/payments/verify/",
            {
                "razorpay_order_id": order_res.data["order"]["razorpay_order_id"],
                "razorpay_payment_id": order_res.data["simulated_payment_id"],
                "razorpay_signature": order_res.data["simulated_signature"],
            },
            format="json",
        )
        self.assertEqual(verify_res.status_code, 200)
        self.assertEqual(verify_res.data["user"]["plan_id"], "pro")
