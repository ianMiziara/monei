from decimal import Decimal, InvalidOperation
import re


def cents(value):
    if type(value) is int:
        return value
    if not isinstance(value, str) or not re.fullmatch(r"-?\d+(?:[,.]\d{1,2})?", value.strip()):
        raise ValueError("Informe um valor como 1250,50, sem separador de milhar, ou centavos inteiros.")
    try:
        return int(Decimal(value.strip().replace(",", ".")) * 100)
    except InvalidOperation as exc:
        raise ValueError("Valor monetário inválido") from exc


def installments(value, count):
    if type(value) is not int or type(count) is not int or count < 1 or value < count:
        raise ValueError("Valor e quantidade de parcelas inválidos")
    base, remainder = divmod(value, count)
    return [base + (i < remainder) for i in range(count)]
