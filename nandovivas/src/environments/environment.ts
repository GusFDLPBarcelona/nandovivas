export const environment = {
  production: false,
  firebase: {
    apiKey: "AIzaSyB_d7vsvBhZpt2QOV_T6dfBUf4tOIoFRNo",
    authDomain: "nando-vivas.firebaseapp.com",
    databaseURL: "https://nando-vivas-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "nando-vivas",
    storageBucket: "nando-vivas.firebasestorage.app",
    messagingSenderId: "260140510317",
    appId: "1:260140510317:web:0b58dec07eaf0e5c062364"
  },
  // Clave PUBLICABLE de Stripe. Es pública por diseño: viaja al navegador con
  // el resto de la web y solo sirve para iniciar pagos, nunca para cobrar ni
  // consultar datos. La clave secreta vive en el gestor de secretos de Google,
  // fuera de este repositorio.
  stripePublishableKey: "pk_test_518owrQAByb1YD1jM4dufF7D2e464yOfKAL3eakiMaRv9rJ0BO7aTX3QYZzbTcr5QJjaCyzcW3DRWY751gILIiOGH00vYSUjkpk",
  // Función de servidor que calcula el total real y prepara el cobro.
  createPaymentIntentUrl: "https://europe-west1-nando-vivas.cloudfunctions.net/createPaymentIntent",
  // Lectura del pedido ya cobrado, para la pagina de confirmacion.
  getOrderUrl: "https://europe-west1-nando-vivas.cloudfunctions.net/getOrder",
  // Todos los pedidos, para el panel. Solo contesta a administradores.
  listOrdersUrl: "https://europe-west1-nando-vivas.cloudfunctions.net/listOrders",
  updateOrderUrl: "https://europe-west1-nando-vivas.cloudfunctions.net/updateOrder"
};
