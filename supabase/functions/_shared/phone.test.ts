import { assertEquals } from 'jsr:@std/assert@1'
import { isValidPhoneBR, phoneVariantsBR } from './phone.ts'

Deno.test('phoneVariantsBR: celular com 9 devolve tambem a forma sem 9', () => {
  assertEquals(phoneVariantsBR('5533998352607'), ['5533998352607', '553398352607'])
  assertEquals(phoneVariantsBR('5511987654321'), ['5511987654321', '551187654321'])
})

Deno.test('phoneVariantsBR: celular sem 9 devolve tambem a forma com 9', () => {
  assertEquals(phoneVariantsBR('553398352607'), ['553398352607', '5533998352607'])
})

Deno.test('phoneVariantsBR: fixo, LID, instagram e vazio nao ganham variante', () => {
  assertEquals(phoneVariantsBR('551133334444'), ['551133334444'])
  assertEquals(phoneVariantsBR('123456789012345'), ['123456789012345'])
  assertEquals(phoneVariantsBR('ig_17841400000000000'), ['ig_17841400000000000'])
  assertEquals(phoneVariantsBR(''), [''])
})

Deno.test('isValidPhoneBR: celular antigo de 8 digitos e valido', () => {
  assertEquals(isValidPhoneBR('6796008095'), true)
  assertEquals(isValidPhoneBR('556796008095'), true)
  assertEquals(isValidPhoneBR('1193334444'), true)
})

Deno.test('isValidPhoneBR: 8 digitos comecando em 0 ou 1 continua invalido', () => {
  assertEquals(isValidPhoneBR('1113334444'), false)
  assertEquals(isValidPhoneBR('1103334444'), false)
})
