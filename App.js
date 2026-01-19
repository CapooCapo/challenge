import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, StyleSheet, TouchableOpacity, FlatList, ActivityIndicator, SafeAreaView } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

// --- 1. Định nghĩa các màn hình ---

const HomeScreen = ({ navigation }) => {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Home</Text>
      <View style={styles.buttonGroup}>
        <TouchableOpacity style={[styles.btn, styles.btnLogin]} onPress={() => navigation.navigate('Login')}>
          <Text style={styles.btnText}>Login</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.btn, styles.btnRegister]} onPress={() => navigation.navigate('Register')}>
          <Text style={styles.btnText}>Register</Text>
        </TouchableOpacity>
        {/* Nút bấm mới cho Task 2 */}
        <TouchableOpacity style={[styles.btn, styles.btnList]} onPress={() => navigation.navigate('List')}>
          <Text style={styles.btnText}>View List (Task 2)</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

// Màn hình mới: Hiển thị danh sách từ API (Task 2)
const ListScreen = () => {
  const [data, setData] = useState([]); // Xóa <Todo[]>
  const [isLoading, setLoading] = useState(true);

  useEffect(() => {
    fetch('https://jsonplaceholder.typicode.com/todos')
      .then((response) => response.json())
      .then((json) => setData(json))
      .catch((error) => console.error(error))
      .finally(() => setLoading(false));
  }, []);

  // Xóa định nghĩa kiểu : { item: Todo }
  const renderItem = ({ item }) => (
    <View style={styles.card}>
      <Text style={styles.cardText}>User id: {item.userId}</Text>
      <Text style={styles.cardText}>Id: {item.id}</Text>
      <Text style={styles.cardText}>Title: {item.title}</Text>
      <Text style={styles.cardText}>Completed: {String(item.completed)}</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.listContainer}>
      {isLoading ? (
        <ActivityIndicator size="large" color="#1a237e" />
      ) : (
        <FlatList
          data={data}
          renderItem={renderItem}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={styles.listContent}
        />
      )}
    </SafeAreaView>
  );
};

const LoginScreen = ({ navigation }) => {
  return (
    <View style={styles.container}>
      <View style={styles.inputContainer}>
        <Text style={styles.label}>Email</Text>
        <TextInput style={styles.input} placeholder="Enter your email address" />
        <Text style={styles.label}>Password</Text>
        <TextInput style={styles.input} placeholder="Enter your password" secureTextEntry />
      </View>
      <TouchableOpacity
        style={[styles.btn, styles.btnAction]}
        onPress={() => navigation.navigate('Profile', { message: 'Successfully logged in' })}
      >
        <Text style={styles.btnText}>Sign in</Text>
      </TouchableOpacity>
    </View>
  );
};

const RegisterScreen = ({ navigation }) => {
  return (
    <View style={styles.container}>
      <View style={styles.inputContainer}>
        <Text style={styles.label}>Email</Text>
        <TextInput style={styles.input} placeholder="Enter your email address" />
        <Text style={styles.label}>Password</Text>
        <TextInput style={styles.input} placeholder="Enter your password" secureTextEntry />
        <Text style={styles.label}>Confirm Password</Text>
        <TextInput style={styles.input} placeholder="Enter your password again" secureTextEntry />
      </View>
      <TouchableOpacity
        style={[styles.btn, styles.btnAction]}
        onPress={() => navigation.navigate('Profile', { message: 'Successfully registered and logged in' })}
      >
        <Text style={styles.btnText}>Sign up</Text>
      </TouchableOpacity>
    </View>
  );
};

const ProfileScreen = ({ route }) => {
  const { message } = route.params;
  return (
    <View style={styles.container}>
      <Text style={styles.message}>{message}</Text>
    </View>
  );
};

// --- 2. Cấu hình Navigator ---
const Stack = createNativeStackNavigator();

export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName="Home">
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="Profile" component={ProfileScreen} />
        <Stack.Screen name="List" component={ListScreen} options={{ title: 'Todo List' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

// --- 3. Styles ---
const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#fff' },
  listContainer: { flex: 1, backgroundColor: '#fff' },
  title: { fontSize: 24, marginBottom: 20 },
  inputContainer: { width: '100%', marginBottom: 20 },
  label: { color: 'purple', fontWeight: 'bold', marginTop: 10 },
  input: { borderWidth: 1, borderColor: '#ddd', padding: 10, borderRadius: 20, marginTop: 5, color: '#000' },
  buttonGroup: { gap: 10, width: '60%' },
  btn: { padding: 15, borderRadius: 10, alignItems: 'center', marginVertical: 5 },
  btnLogin: { backgroundColor: '#1a237e' },
  btnRegister: { backgroundColor: '#1a237e' },
  btnList: { backgroundColor: '#e65100' },
  btnAction: { backgroundColor: '#1a237e', width: '40%', marginTop: 20 },
  btnText: { color: 'white', fontWeight: 'bold' },
  message: { fontSize: 18, color: 'gray', textAlign: 'center' },
  listContent: { padding: 20 },
  card: {
    backgroundColor: '#dfb076',
    borderWidth: 2,
    borderColor: '#000',
    padding: 15,
    marginBottom: 20,
    alignItems: 'center',
  },
  cardText: {
    fontSize: 14,
    color: '#333',
    textAlign: 'center',
    marginVertical: 2,
  },
});
