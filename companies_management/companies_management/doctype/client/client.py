# Copyright (c) 2025, Berdyshev AV and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document
import os
import requests
from requests.exceptions import HTTPError, ConnectionError, Timeout
from typing import Dict, Any


class Client(Document):
    pass

class DadataConfig:
    def __init__(self):
        self.api_key = os.environ.get("DADATA_API_KEY")
        if not self.api_key:
            frappe.log_error("Dadata API key not found in environment variables")
            frappe.throw("Dadata API ключ не настроен. Добавьте DADATA_API_KEY в переменные окружения.")
        self.find_by_id_url = "https://suggestions.dadata.ru/suggestions/api/4_1/rs/findById/party"
        self.suggest_party_url = "https://suggestions.dadata.ru/suggestions/api/4_1/rs/suggest/party"
        self.timeout = 5
        self.max_retries = 3
        self.retry_backoff = 2 

class DadataHttpClient:
    def __init__(self, config: DadataConfig):
        self.config = config
        self.headers = {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Authorization": f"Token {self.config.api_key}"
        }

    def post(self, url: str, data: Dict[str, Any]) -> Dict[str, Any]:
        for attempt in range(1, self.config.max_retries + 1):
            try:
                response = requests.post(url, json=data, headers=self.headers, timeout=self.config.timeout)
                response.raise_for_status()
                return response.json()
            except (ConnectionError, Timeout) as e:
                if attempt == self.config.max_retries:
                    frappe.log_error(f"Dadata connection error after {self.config.max_retries} attempts: {e}")
                    frappe.throw("Ошибка соединения с Dadata. Попробуйте позже.")
            except HTTPError as e:
                frappe.log_error(f"Dadata API HTTP error: {e.response.status_code} - {e.response.text}")
                frappe.throw("Ошибка при получении данных от Dadata: неверный ответ сервера.")
            except Exception as e:
                frappe.log_error(f"Unexpected Dadata API error: {e}")
                frappe.throw("Неизвестная ошибка при работе с Dadata.")

class DadataService:
    def __init__(self, client: DadataHttpClient, config: DadataConfig):
        self.client = client
        self.config = config

    def get_address_by_inn(self, inn: str) -> Dict[str, Any]:
        result = self.client.post(self.config.find_by_id_url, {"query": inn})
        suggestions = result.get("suggestions", [])
        if suggestions:
            return suggestions[0]
        return {"error": "Организация не найдена"}

    def get_party_suggestions(self, query: str, count: int = 10) -> Dict[str, Any]:
        return self.client.post(self.config.suggest_party_url, {"query": query, "count": count})


@frappe.whitelist()
def get_address_by_inn(inn: str) -> Dict[str, Any]:
    config = DadataConfig()
    client = DadataHttpClient(config)
    service = DadataService(client, config)
    return service.get_address_by_inn(inn)

@frappe.whitelist()
def get_party_suggestions(query: str) -> Dict[str, Any]:
    config = DadataConfig()
    client = DadataHttpClient(config)
    service = DadataService(client, config)
    try:
        return service.get_party_suggestions(query)
    except frappe.ValidationError:
        return {"suggestions": []}