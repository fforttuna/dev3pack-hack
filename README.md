# Avala

**Experiencia laboral en turismo que se puede comprobar, y reservas con garantía, sobre Solana.**

Proyecto de la **Dev3pack Global Hackathon** (27 al 29 de noviembre de 2026), hub de Santiago de Chile.

> **In short (English):** Avala lets a tourism operator sign a worker's experience record, backed by a
> tourism network, so anyone can verify it by scanning a QR code. A verified guide can then take tour
> bookings with a deposit held by a Solana program: paid to the guide when the tourist confirms the
> tour, refunded if the guide cancels, split 50/50 if nobody acts before the deadline. Users never
> install or connect a wallet. Devnet only.

| | |
|---|---|
| Programa en devnet | [`GRsULcg9bmZWcTiubKwP8GxdQFm1J2Ny7TXrpGratwd8`](https://explorer.solana.com/address/GRsULcg9bmZWcTiubKwP8GxdQFm1J2Ny7TXrpGratwd8?cluster=devnet) |
| Demo | _por publicar_ |
| Video (menos de 3 minutos) | _por publicar_ |

## El problema

En turismo, mucha gente trabaja por temporada y sin contrato largo: guías, choferes, cocineras,
anfitriones. Cuando buscan el siguiente trabajo, su experiencia es solo su palabra. Quien contrata
o reserva no tiene cómo comprobarla, y quien trabajó bien no tiene cómo demostrarlo.

Al mismo tiempo, las reservas directas con guías independientes fallan por los dos lados: el turista
no llega, o el guía cancela, y no hay nada en juego que lo evite.

Este es un dolor concreto de redes de turismo como RedTur, el proyecto del que nace la idea.

## Qué hace Avala

1. **Una red o asociación de turismo** se inscribe y autoriza a las empresas que pueden firmar.
2. **Una empresa de turismo** firma la experiencia de quien trabajó con ella: rol, fechas y una descripción.
3. **La persona que trabajó** acepta su constancia y la comparte con un enlace o un código QR.
4. **Cualquiera** abre ese enlace y ve un sello: quién firmó, qué red respalda a esa empresa, si la
   constancia sigue vigente y si el texto fue alterado.
5. **Reserva con garantía:** la persona con una constancia aceptada crea un enlace de reserva para un
   tour. El turista deja una garantía que el programa retiene:
   - si el turista confirma que hizo el tour, la garantía va a la guía;
   - si la guía cancela, vuelve entera al turista;
   - si llega la fecha límite y nadie hizo nada, se reparte por mitades.
6. Cada tour confirmado queda sumado en el sello de la constancia: experiencia firmada por un
   tercero, más trabajo real con algo en juego.

**Sin billetera.** La persona no instala ni conecta nada: su cuenta se crea sola en su dispositivo
y recibe un saldo de prueba para operar. Quien ya usa Phantom puede conectarla si quiere.

## Por qué blockchain

- **La constancia no depende de Avala ni de la red.** Si la plataforma desaparece, la firma sigue
  siendo comprobable por cualquiera, y la persona se la lleva a donde vaya.
- **Nadie puede fabricarla ni editarla después.** Solo una empresa autorizada por la red puede
  firmar, y el programa guarda la huella del texto: si alguien lo cambia, el sello lo dice.
- **La garantía no la custodia nadie.** La retiene el programa y la reparte según reglas públicas
  que ni Avala, ni la guía, ni el turista pueden torcer.
- **Lo personal queda fuera de la cadena.** El texto de la constancia viaja en el enlace; en la
  cadena queda solo su huella y quién firmó.

### Qué usa de Solana

- Un programa propio escrito en Rust con **Anchor**, publicado en devnet.
- **Cuentas derivadas (PDA)** para la red, la empresa autorizada, la constancia y la reserva.
- **Custodia de fondos en una cuenta del programa**: la garantía queda retenida en la cuenta de la
  reserva y solo el programa la mueve.
- **Llamada al programa del sistema (CPI)** para recibir la garantía.
- **Reloj de la cadena** para la fecha límite y el cierre de reservas vencidas, que cualquiera puede ejecutar.
- **Eventos y errores propios**, que la web traduce a mensajes en lenguaje simple.

Instrucciones del programa: `create_network`, `authorize_operator`, `set_operator_active`,
`issue_record`, `accept_record`, `revoke_record`, `open_booking`, `confirm_tour`, `cancel_booking`,
`settle_expired_booking`.

## Cómo probarlo

### En la demo

1. Abre la demo y elige «Represento a una red o asociación de turismo». Crea una red.
2. En el pie de página, «Probar como otra persona» te deja cambiar de cuenta en el mismo navegador
   para hacer los demás papeles: empresa, persona que trabajó y turista.
3. Sigue el recorrido: autorizar a la empresa, pedir y firmar la constancia, aceptarla, crear un
   enlace de reserva, reservar, confirmar el tour y abrir el sello.

Todo ocurre en devnet, con moneda de prueba sin valor real.

### En tu equipo

Requisitos: Rust, Solana CLI, Anchor 1.2 y Node 20 o superior.

```bash
# Programa: compilar y correr las pruebas
cd anchor
anchor build
cargo test

# Web
cd ../web
npm install
cp .env.example .env.local
npm run dev
```

La web apunta a devnet y al programa publicado sin configurar nada. Para que prepare cuentas nuevas
con saldo de prueba, define en `.env.local` la llave de una cuenta de devnet con saldo
(`FUNDER_KEYPAIR_PATH` o `FUNDER_SECRET_KEY`). Sin eso, la web funciona conectando Phantom en devnet.

## Estructura

```
anchor/   Programa de Solana (Rust + Anchor) y sus pruebas con LiteSVM
web/      Aplicación web (Next.js 15, React 19, Tailwind 4)
```

## Límites conocidos

Esto es un prototipo de hackathon. Lo decimos claro:

- **Solo devnet.** No maneja dinero real y el programa no fue auditado.
- **Una constancia no es un documento oficial.** Prueba que una empresa autorizada por una red la
  firmó, nada más. No acredita títulos ni la calidad del servicio.
- **«Tours confirmados» cuenta reservas con garantía que el turista confirmó.** No mide si el tour fue bueno.
- **La marca «Red reconocida por Avala» sale de una lista que mantenemos a mano.** Cualquiera puede
  crear una red con cualquier nombre; las que no están en la lista aparecen como «no reconocidas».
- **La cuenta vive en el navegador.** Si la persona borra sus datos o cambia de dispositivo, pierde
  el acceso a esa cuenta. Sirve para una demo; un producto real necesita recuperación de cuenta.
- **El texto de la constancia viaja en el enlace.** En la cadena queda solo su huella: si se pierde
  el enlace, el sello sigue comprobable pero el texto no se recupera.
- **El saldo de prueba lo regala una cuenta nuestra**, con topes simples que viven en la memoria
  del servidor. En un producto real, la red o la empresa patrocinarían los costos de operación, que
  son mínimos, y la garantía la pondría el turista con su propio dinero.
- **Los plazos se calculan con el reloj del dispositivo** y los valida el reloj de la cadena. Un
  equipo con la hora mal puesta puede ver rechazada una reserva con plazo corto.
- **La garantía en la demo tiene un máximo de 0,04 SOL**, para que una cuenta nueva pueda pagarla.
- **La llave que puede actualizar el programa es una sola.** Para producción correspondería una
  autoridad compartida o renunciar a la actualización.

## Próximos pasos

- Integrar Avala a RedTur: constancias emitidas desde el perfil de cada empresa y el sello visible
  en el perfil público de cada persona. Hoy Avala es una aplicación aparte y no está conectada a RedTur.
- Usar las constancias y los tours confirmados como señales confiables para emparejar personas y
  empresas, manteniendo el perfil personal privado y fuera de la cadena.
- Transacciones patrocinadas y pago de la garantía con medios de pago comunes.
- Recuperación de cuenta sin frases semilla.

## Qué existía antes y qué se hizo en la hackathon

- **Antes:** RedTur, un proyecto aparte de la misma autora, que es de donde viene el problema.
  Avala no usa código, datos ni infraestructura de RedTur.
- **Durante la hackathon:** todo lo que hay en este repositorio: el programa, sus pruebas y la web.

## Uso de inteligencia artificial

El código del programa y de la web fue escrito con **Claude Code** (Anthropic), usando agentes para
programar, probar y revisar seguridad y experiencia de uso. La autora definió el problema, el
alcance y las reglas del producto (incluido el reparto por mitades al vencer el plazo), tomó cada
decisión y aprobó cada cambio y cada publicación.

## Seguridad

Este proyecto usa solo la red de prueba de Solana (devnet). Ninguna llave privada, frase semilla ni
archivo `.env` real forma parte del repositorio.
